import Hematome.Numeric

/-!
# Capabilities

What a guest can ask of the host, what a manifest grants, and the one function that consults the
host. RFC-0006 and RFC-0008 define the policy.
-/

namespace Hematome

/-! ## Requests -/

/-- The functions of the import module `hematome_v1` (RFC-0005). -/
inductive HostFn where
  | netSend | fsRead | fsWrite | fsStat | fsList | clockNow | secretOpen | secretSign | fuelRemaining
deriving DecidableEq, Repr, Inhabited

/-- What the host is asked. The bytes are copies, so later writes of the guest do not change them. -/
structure Request where
  fn      : HostFn
  scalars : List UInt64
  inputs  : List ByteArray
  cap     : Nat

/-- What the host answers: the result of the call, and the bytes for the reply buffer. -/
structure Reply where
  result : UInt64
  bytes  : ByteArray

structure Exchange where
  request : Request
  reply   : Reply

/-- The host. Its answer can depend on every earlier exchange, newest first. -/
abbrev Env := List Exchange → Request → Reply

/-- A guest error code as a slot (section 03). -/
def errno (n : Nat) : UInt64 := 0 - UInt64.ofNat n

/-! ## Manifest -/

/-- A request in the form that the policy checks. Paths are lists of components, so `/v1` is a
prefix of `/v1/x` and not of `/v10`. `size` is the length of the encoded request. -/
inductive Action where
  | net (scheme host : String) (port : Nat) (method : String) (path : List String) (size : Nat)
      (auth : Option Nat)
  | fsRead (path : List String)
  | fsWrite (path : List String) (size : Nat)
  | clock
  | secretOpen
  | sign (secret : Nat) (size : Nat)
deriving DecidableEq, Repr

structure NetRule where
  scheme     : String
  host       : String
  port       : Nat
  methods    : List String
  pathPrefix : List String
  maxRequest : Nat

/-- Mounts do not nest, so at most one contains a path. -/
structure Mount where
  guest   : List String
  write   : Bool
  maxFile : Nat

/-- Where a secret may be used: sent to these hosts, or to sign messages up to a size. -/
inductive SecretUse where
  | bearer (hosts : List String)
  | sign (maxMessage : Nat)

structure SecretGrant where
  use     : SecretUse
  maxUses : Nat

/-- The effect of a denial on the guest: the run ends, or the call returns `DENIED`. -/
inductive Denial where | trap | errno
deriving DecidableEq, Repr

/-- What the embedder grants. An absent section grants nothing. -/
structure Manifest where
  denial : Denial := .trap
  net    : Option (List NetRule) := none
  fs     : Option (List Mount) := none
  clock  : Bool := false
  secret : Option (List SecretGrant) := none

/-- Everything that decides about a request. `parse` and `scan` are arbitrary functions: the claims
about this model hold for every request grammar and for every scanner and set of secrets. -/
structure Policy where
  manifest : Manifest := {}
  /-- Decodes a request, or refuses one that does not follow the encoding. -/
  parse    : Request → Option Action := fun _ => none
  /-- Finds credential material. The vault provides it, so it depends on the secrets. -/
  scan     : ByteArray → Bool := fun _ => false

namespace Policy

/-- Without a `secret` section the vault is empty, and nothing can leak from it. -/
def leaks (p : Policy) (bytes : ByteArray) : Bool := p.manifest.secret.isSome && p.scan bytes

/-- The secret that a request uses. -/
def _root_.Hematome.Action.secret? : Action → Option Nat
  | .net _ _ _ _ _ _ auth => auth
  | .sign secret _ => some secret
  | _ => none

/-- The action behind a valid request: it follows the encoding, and its secret handle exists. -/
def action (p : Policy) (req : Request) : Option Action :=
  (p.parse req).filter fun a => a.secret?.all (· < (p.manifest.secret.getD []).length)

/-- How often earlier exchanges used the secret `i`. -/
def uses (p : Policy) (hist : List Exchange) (i : Nat) : Nat :=
  hist.countP fun e => (p.action e.request).any fun a => a.secret? == some i

/-- The secret `i` is granted for a use that satisfies `ok`, and is not used up. -/
def mayUse (p : Policy) (hist : List Exchange) (i : Nat) (ok : SecretUse → Bool) : Bool :=
  match (p.manifest.secret.getD [])[i]? with
  | some g => ok g.use && p.uses hist i < g.maxUses
  | none => false

/-- A mount contains the path and satisfies `ok`. -/
def inMount (p : Policy) (path : List String) (ok : Mount → Bool) : Bool :=
  (p.manifest.fs.getD []).any fun m => m.guest.isPrefixOf path && ok m

/-- The manifest grants this action after the exchanges in `hist`. -/
def permits (p : Policy) (hist : List Exchange) : Action → Bool
  | .net scheme host port method path size auth =>
    ((p.manifest.net.getD []).any fun r =>
      r.scheme == scheme && r.host == host && r.port == port && r.methods.contains method
        && r.pathPrefix.isPrefixOf path && size ≤ r.maxRequest)
    && auth.all fun i => p.mayUse hist i fun
      | .bearer hosts => scheme == "https" && hosts.contains host
      | .sign _ => false
  | .fsRead path => p.inMount path fun _ => true
  | .fsWrite path size => p.inMount path fun m => m.write && size ≤ m.maxFile
  | .clock => p.manifest.clock
  | .secretOpen => p.manifest.secret.isSome
  | .sign i size => p.mayUse hist i fun
      | .sign max => size ≤ max
      | .bearer _ => false

/-- The policy allows the request. It sees the manifest, the request and earlier exchanges of the
same guest, and never the host. -/
def allows (p : Policy) (hist : List Exchange) (req : Request) : Bool :=
  (p.action req).any (p.permits hist)

end Policy

/-! ## Answers -/

/-- What a request leads to: the end of the run, an error code, or a reply of the host. -/
inductive Answer where
  | trap (t : Trap)
  | error (n : Nat)
  | reply (rep : Reply)

/-- Answers a request. This is the only definition that consults the environment, and it does so
only for a request that is allowed. A request without an action is `INVALID`. Credential material
in a request or a reply ends the run, whatever the denial mode. -/
def Policy.answer (p : Policy) (env : Env) (hist : List Exchange) (req : Request) : Answer :=
  if p.allows hist req then
    if req.inputs.any p.leaks then .trap .exfiltrationBlocked
    else if p.leaks (env hist req).bytes then .trap .exfiltrationBlocked
    else .reply (env hist req)
  else if (p.action req).isNone then .error 2
  else match p.manifest.denial with
    | .trap => .trap .capabilityDenied
    | .errno => .error 1

/-! ## Non-interference -/

/-- Two environments give equal replies to every request that the policy allows. They may differ in
any way on the others. -/
def EnvAgree (p : Policy) (e₁ e₂ : Env) : Prop :=
  ∀ hist req, p.allows hist req = true → e₁ hist req = e₂ hist req

theorem answer_agree {p e₁ e₂} (h : EnvAgree p e₁ e₂) (hist req) :
    p.answer e₁ hist req = p.answer e₂ hist req := by
  unfold Policy.answer
  split
  · rename_i ha; rw [h hist req ha]
  · rfl

/-- Without a `secret` section, answers do not depend on the scanner and so not on any secret. -/
theorem answer_scan (p : Policy) (hs : p.manifest.secret = none) (scan : ByteArray → Bool)
    (env hist req) : { p with scan }.answer env hist req = p.answer env hist req := by
  have none₁ : ({ p with scan } : Policy).leaks = fun _ => false := by
    funext b; simp [Policy.leaks, hs]
  have none₂ : p.leaks = fun _ => false := by funext b; simp [Policy.leaks, hs]
  unfold Policy.answer
  rw [none₁, none₂]
  rfl

end Hematome
