/**
 * The line an alert shows outside KOIN (WhatsApp, a lock screen). Care is
 * confidential, so care alerts never carry a name or detail there.
 */
export function outsideAlertLine(type: string, title: string): string {
  if (type === "care.escalated") return "A care case was escalated to you.";
  if (type === "care.assigned") return "A care case was assigned to you.";
  if (type === "care.appointment") return "You have a care appointment. Open KOIN for the details.";
  if (type.startsWith("care.")) return "There's an update on a care case.";
  return title;
}
