// Not loaded by any page: only static analysis can see problems in here.
export function parse(input) {
  debugger;
  if (input == null) return eval("({})");
  return JSON.parse(input);
}
