function date(value: string): Date {
  const result = new Date(value);
  if (!Number.isFinite(result.getTime())) throw new Error('Invalid message timestamp');
  return result;
}

export function messageDay(value: string): string {
  const result = date(value);
  return `${result.getFullYear()}-${result.getMonth() + 1}-${result.getDate()}`;
}

export function messageTime(value: string, language: string): string {
  return date(value).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function messageDate(value: string, language: string): string {
  return date(value).toLocaleDateString(language, { day: 'numeric', month: 'long', year: 'numeric' });
}
