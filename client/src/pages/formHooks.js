import { useEffect, useRef } from "react";

// Moves focus to the first input the server rejected, so its message is read
// out. Put the returned ref on the form.
export function useFocusInvalid(error) {
  const formRef = useRef(null);
  useEffect(() => {
    if (error) formRef.current.querySelector('[aria-invalid="true"]')?.focus();
  }, [error]);
  return formRef;
}

// For a form's messages by input. Drops one input's message once it changes, so
// it doesn't stay under a field that's been fixed. Use as setFields(without("email")).
export function without(name) {
  return (fields) => {
    if (!(name in fields)) return fields;
    const rest = { ...fields };
    delete rest[name];
    return rest;
  };
}

// False once the page is gone, so a late reply doesn't pull someone away from
// wherever they went next.
export function useStillHere() {
  const stillHere = useRef(true);
  useEffect(() => {
    stillHere.current = true;
    return () => {
      stillHere.current = false;
    };
  }, []);
  return stillHere;
}
