/**
 * Fills `{name}` placeholders in catalog messages. Framework-free and without Node or browser
 * APIs, so the server, the browser and the terminal client can share it.
 */

const placeholderPattern = /\{(\w+)\}/g;

/**
 * Replaces every `{name}` placeholder with its value.
 *
 * @throws When a placeholder has no value, so an incomplete message never reaches a user.
 */
export function formatMessage(
  template: string,
  values: Record<string, string | number> = {},
): string {
  return template.replace(placeholderPattern, (_match, name: string) => {
    if (!Object.hasOwn(values, name)) throw new Error(`Missing message value: ${name}`);
    return String(values[name]);
  });
}

/** Lists the placeholder names of a message in order of appearance, for catalog checks. */
export function messagePlaceholders(template: string): string[] {
  return [...template.matchAll(placeholderPattern)].map((match) => match[1] ?? '');
}
