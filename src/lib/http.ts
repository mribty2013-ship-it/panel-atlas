export function redirectTo(path: string): Response {
  return new Response(null, { status: 303, headers: { Location: path } });
}

export function textField(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}
