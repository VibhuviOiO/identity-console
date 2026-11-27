import "server-only";
import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

let transporter: Transporter | null | undefined;

function getTransport(): Transporter | null {
  if (transporter !== undefined) return transporter;
  const host = process.env.SMTP_HOST;
  if (!host) {
    transporter = null;
    return null;
  }
  transporter = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 1025),
    secure: process.env.SMTP_SSL === "true",
    requireTLS: process.env.SMTP_STARTTLS === "true",
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || "" }
      : undefined,
    tls: { rejectUnauthorized: process.env.SMTP_TLS_REJECT_UNAUTHORIZED !== "false" },
  });
  return transporter;
}

export async function sendMail(input: { to: string; subject: string; text: string }): Promise<boolean> {
  const transport = getTransport();
  if (!transport) return false;
  await transport.sendMail({
    from: process.env.SMTP_FROM || "no-reply@localhost",
    to: input.to,
    subject: input.subject,
    text: input.text,
  });
  return true;
}
