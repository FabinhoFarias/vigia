export interface InstitutionalEmailMessage {
  municipalityId: string;
  to: string;
  subject: string;
  html: string;
  apiKey?: string;
  senderEmail?: string;
  senderName?: string;
}

export interface InstitutionalEmailPort {
  send(message: InstitutionalEmailMessage): Promise<{ messageId: string }>;
}
