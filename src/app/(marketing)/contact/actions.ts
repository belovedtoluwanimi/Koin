"use server";
import { z } from "zod";
import type { ActionState } from "@/components/ui/form";
import { COMPANY } from "@/lib/company";
import { act, str } from "@/server/action";
import { clientInfo } from "@/server/auth/session";
import { sendEmail } from "@/server/email";
import { ValidationError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { CONTACT_TOPICS } from "./topics";

const schema = z.object({
  name: z.string().trim().min(2, "Tell us your name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(200),
  church: z.string().trim().max(120),
  phone: z.string().trim().max(30),
  topic: z.enum(CONTACT_TOPICS, { message: "Choose what your message is about" }),
  message: z.string().trim().min(10, "Tell us a little more").max(4000, "Please keep it under 4,000 characters"),
});

/** The Contact page form: emails the KOIN team, with Reply going straight to the sender. */
export async function contactAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    // Bots fill every field, including this hidden one. Pretend it worked.
    if (str(fd, "website")) return "Thank you. We'll reply within one working day.";
    const { ip, userAgent } = await clientInfo();
    await rateLimit(`contact:${ip}`, 5, 3600);
    const input = schema.parse({
      name: str(fd, "name"),
      email: str(fd, "email"),
      church: str(fd, "church"),
      phone: str(fd, "phone"),
      topic: str(fd, "topic"),
      message: str(fd, "message"),
    });
    const fallback = COMPANY.phone ? ` or WhatsApp us on ${COMPANY.phone}` : "";
    if (!COMPANY.email) throw new ValidationError(`Messages can't be sent from this page yet. Please email us${fallback}.`);
    const res = await sendEmail({
      to: COMPANY.email,
      replyTo: input.email,
      subject: `[KOIN contact] ${input.topic} — ${input.name}${input.church ? `, ${input.church}` : ""}`,
      text: [
        `From: ${input.name} <${input.email}>`,
        input.church ? `Church: ${input.church}` : null,
        input.phone ? `Phone: ${input.phone}` : null,
        `About: ${input.topic}`,
        "",
        input.message,
        "",
        `— Sent from the KOIN contact page. Reply to this email to answer ${input.name} directly.`,
        userAgent ? `(Browser: ${userAgent})` : null,
      ]
        .filter((l): l is string => typeof l === "string")
        .join("\n"),
    });
    if (!res.delivered) throw new ValidationError(`Sorry, your message couldn't be sent just now. Please email ${COMPANY.email}${fallback}.`);
    return `Thank you, ${input.name.split(" ")[0]}. Your message has reached the KOIN team, and we'll reply to ${input.email} within one working day.`;
  });
}
