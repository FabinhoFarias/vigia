import type {
  InstitutionalEmailMessage,
  InstitutionalEmailPort,
} from "../../application/ports/institutional-email";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

export class BrevoInstitutionalEmail implements InstitutionalEmailPort {
  async send(message: InstitutionalEmailMessage) {
    const apiKey = message.apiKey ?? process.env.BREVO_API_KEY;
    const senderEmail = message.senderEmail ?? process.env.VIGIA_EMAIL_FROM;
    if (!apiKey || !senderEmail)
      throw new Error("EMAIL_TRANSPORT_NOT_CONFIGURED");

    const senderName =
      message.senderName ?? process.env.VIGIA_EMAIL_SENDER_NAME ?? "VIGIA+";
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: {
        "api-key": apiKey,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: message.to }],
        subject: message.subject,
        htmlContent: message.html,
      }),
    });
    if (!response.ok) throw new Error(`EMAIL_PROVIDER_HTTP_${response.status}`);
    const result = (await response.json()) as { messageId?: unknown };
    if (typeof result.messageId !== "string" || !result.messageId)
      throw new Error("EMAIL_PROVIDER_MESSAGE_ID_MISSING");
    return { messageId: result.messageId };
  }
}

export function temporaryPasswordEmail(input: {
  name: string;
  password: string;
  municipalityName: string;
  brandName?: string;
  brandColor?: string;
  appUrl?: string;
}) {
  const name = escapeHtml(input.name);
  const password = escapeHtml(input.password);
  const municipalityName = escapeHtml(input.municipalityName);
  const brandName = escapeHtml(input.brandName ?? "VIGIA+");
  const brandColor = escapeHtml(input.brandColor ?? "#006B4F");
  const appUrl = escapeHtml(input.appUrl ?? "");
  return {
    subject: `Acesso à plataforma ${brandName}`,
    html: `<main style="font-family:Arial,sans-serif;color:#172033"><h1 style="color:${brandColor}">Seu acesso ao ${brandName}</h1><p>Olá, ${name}.</p><p>Foi criado um acesso para ${municipalityName}.</p><p>Senha temporária: <strong>${password}</strong></p><p>Entre na plataforma e altere esta senha no primeiro acesso. A senha temporária expira em 48 horas.</p>${appUrl ? `<p><a href="${appUrl}">Acessar a plataforma</a></p>` : ""}<p>Se você não esperava este e-mail, procure o administrador da instituição.</p></main>`,
  };
}
