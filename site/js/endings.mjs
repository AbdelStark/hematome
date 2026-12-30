// What each trap code means, by number. 0 is a guest that returned.
export const endings = {
  0: ['It returned', 'The guest finished inside its limits.'],
  1: ['Trap 1, Unreachable', 'The guest ran an instruction that always stops it.'],
  2: ['Trap 2, IntegerDivideByZero', 'The guest divided by zero.'],
  3: ['Trap 3, IntegerOverflow', 'The result does not fit.'],
  4: ['Trap 4, MemoryOutOfBounds', 'The address is outside its memory. Nothing was touched.'],
  5: ['Trap 5, TableOutOfBounds', 'The table has no such entry.'],
  6: ['Trap 6, UninitializedElement', 'The table entry is empty.'],
  7: ['Trap 7, IndirectCallTypeMismatch', 'The function has another type, so it was not called.'],
  8: ['Trap 8, OutOfFuel', 'The budget is spent. No loop is free.'],
  9: ['Trap 9, CallDepthExceeded', 'One call too deep. The host stack did not grow at all.'],
  10: ['Trap 10, ValueStackExceeded', 'The next function would not fit on the value stack.'],
  11: ['Trap 11, MemoryLimitExceeded', 'It asked for more pages than its limit.'],
  12: ['Trap 12, CapabilityDenied', 'It asked the host for something that it may not have.'],
  13: ['Trap 13, ExfiltrationBlocked', 'A secret was found in a request or a reply, and held back.'],
  14: ['Trap 14, HostCallLimit', 'Too many host calls.'],
}
