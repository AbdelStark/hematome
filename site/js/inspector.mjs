// The inspector of escape.html: the host calls, the steps and the place of the ending. Everything goes
// into the page as text.
import { endings } from './endings.mjs'
import { errors, reasons } from './reasons.mjs'
import { Steps, effect, opcode } from './trace.mjs'

const $ = (id) => document.getElementById(id)
const number = (n) => n.toLocaleString('en')
const ROWS = 7

function row(cells) {
  const node = document.createElement('tr')
  node.append(...cells.map((content) => {
    const cell = document.createElement('td')
    cell.textContent = content
    return cell
  }))
  return node
}

const call = (c, i) => {
  const [name, why] = reasons[c.reason] ?? [`Reason ${c.reason}`, '']
  const result = c.reason !== 0 && c.result === 0 ? 'ended the run' : errors[c.result] ?? `${c.result}`
  return row([number(i + 1), c.import, c.reason === 0 ? 'allowed' : 'denied', c.reason === 0 ? why : `${name}. ${why}`, `${number(c.request.bytes)} bytes`, result, `${c.fuel_before}`])
}

const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ')

let steps
let ending
let wanted
let moving = false

async function move(index) {
  wanted = Math.max(0, Math.min(steps.total, index))
  $('step').value = wanted
  // The runner has one run at a time. The last wish counts.
  if (moving) return
  moving = true
  const mine = steps
  try {
    for (let shown; shown !== wanted && mine === steps;) {
      shown = wanted
      const first = Math.max(0, Math.min(shown - 3, steps.total + 1 - ROWS))
      const window = await mine.window(first, ROWS)
      if (mine !== steps) return
      const rows = window.map((s) => row([number(Number(s.number) + 1), `${s.func}`, opcode(s.code), `${s.value}`, effect(s), number(s.fuel)]))
      if (first + ROWS > steps.total) {
        const end = row(['end', ''])
        end.className = 'stop'
        end.lastChild.colSpan = 5
        end.lastChild.textContent = ending
        rows.push(end)
      }
      rows[shown - first]?.setAttribute('aria-current', 'step')
      $('log').replaceChildren(...rows)
      $('step').setAttribute('aria-valuetext', shown === steps.total ? ending : `Step ${shown + 1}, ${opcode(window[shown - first].code)}`)
    }
  } catch (error) {
    // If a new choice has ended the run, it brings its own steps.
    if (mine === steps) $('log').replaceChildren(row([error.message]))
  } finally {
    moving = false
    if (mine !== steps && steps) move(wanted)
  }
}

export function hide() {
  steps = undefined
  $('inspect').hidden = true
}

// Shows a run that has ended. `rerun(first, count)` runs the same guest again, for a part of its trace.
export function inspect({ report, inspection }, guest, rerun) {
  const { kind, code, site } = report.ending
  ending = endings[kind === 'trapped' ? code : 0][0]
  $('calls').replaceChildren(...inspection.records.map(call))
  if (inspection.records.length === 0) $('calls').replaceChildren(row(['Nothing.', '', '', '', '', '', '']))
  $('place').hidden = !site
  if (site) {
    const at = site.byte_offset
    $('where').textContent = `Function ${site.func}, instruction ${site.op}: ${opcode(guest[at])}, at byte ${at} of ${guest.length} in the module.`
    // The first byte of the instruction, with up to eight before and after it.
    const mark = document.createElement('mark')
    mark.textContent = hex(guest.subarray(at, at + 1))
    $('bytes').replaceChildren(`${hex(guest.subarray(Math.max(0, at - 8), at))} `, mark, ` ${hex(guest.subarray(at + 1, at + 9))}`)
  }
  steps = new Steps(report.steps, rerun)
  wanted = steps.total
  $('step').max = steps.total
  $('inspect').hidden = false
  move(steps.total)
}

$('step').addEventListener('input', () => move(Number($('step').value)))
$('back').addEventListener('click', () => move(wanted - 1))
$('forward').addEventListener('click', () => move(wanted + 1))
