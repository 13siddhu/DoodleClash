import { Resend } from 'resend';
import { env } from '../../config/env.js';
import type { EmailDeliveryResult } from '../../types/index.js';

export interface VerificationEmailInput {
  to: string;
  recipientName: string;
  companyName: string;
  verificationUrl: string;
  purpose: 'COMPANY_REGISTRATION' | 'EMPLOYEE_INVITATION';
  expiresHours: number;
}

export interface InvitationEmailInput {
  to: string;
  companyName: string;
  inviterName: string;
  role: 'COMPANY_ADMIN' | 'EMPLOYEE';
  acceptUrl: string;
  expiresHours: number;
}

export interface EmailProvider {
  sendVerificationEmail(input: VerificationEmailInput): Promise<EmailDeliveryResult>;
  sendInvitationEmail(input: InvitationEmailInput): Promise<EmailDeliveryResult>;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function wrapEmailLayout(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;overflow:hidden;">
      <tr>
        <td style="padding:24px 28px;background:#4f46e5;color:#ffffff;">
          <div style="font-size:20px;font-weight:800;letter-spacing:0.5px;">DOODLE CLASH</div>
          <div style="font-size:12px;opacity:0.9;margin-top:2px;">Draw it. Guess it. Win it.</div>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          <h1 style="margin:0 0 12px;font-size:22px;color:#0f172a;">${escapeHtml(title)}</h1>
          ${bodyHtml}
        </td>
      </tr>
      <tr>
        <td style="padding:16px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
          Sent by Doodle Clash. If you did not expect this email, you can safely ignore it.
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export class ResendEmailService implements EmailProvider {
  private readonly resend: Resend | null;

  constructor(apiKey = env.RESEND_API_KEY) {
    this.resend = apiKey ? new Resend(apiKey) : null;
  }

  public isConfigured(): boolean {
    return this.resend !== null;
  }

  async sendVerificationEmail(input: VerificationEmailInput): Promise<EmailDeliveryResult> {
    if (!this.resend) {
      if (env.NODE_ENV !== 'test') {
        console.warn(
          `[email] RESEND_API_KEY is not configured; verification email to ${input.to} was not delivered.`,
        );
      }
      return {
        delivered: false,
        provider: 'resend',
        reason: 'RESEND_NOT_CONFIGURED',
      };
    }

    const isCompany = input.purpose === 'COMPANY_REGISTRATION';
    const subject = isCompany
      ? `Verify your email to launch ${input.companyName} on Doodle Clash`
      : `Verify your email to join ${input.companyName} on Doodle Clash`;

    const intro = isCompany
      ? `Thanks for registering <strong>${escapeHtml(input.companyName)}</strong>. Confirm your email address to activate your company workspace and sign in as your company admin.`
      : `Confirm your email address to activate your membership in <strong>${escapeHtml(input.companyName)}</strong>.`;

    const html = wrapEmailLayout(
      isCompany ? 'Verify your workspace email' : 'Verify your employee email',
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Hi ${escapeHtml(input.recipientName)},</p>
       <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#334155;">${intro}</p>
       <p style="margin:0 0 24px;">
         <a href="${escapeHtml(input.verificationUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:10px;font-size:14px;">Verify Email Address</a>
       </p>
       <p style="margin:0;font-size:13px;line-height:1.5;color:#64748b;">This link expires in ${input.expiresHours} hours and can only be used once.</p>`,
    );

    const text = `Hi ${input.recipientName},\n\nVerify your email for ${input.companyName} on Doodle Clash:\n${input.verificationUrl}\n\nThis link expires in ${input.expiresHours} hours.`;

    try {
      const result = await this.resend.emails.send({
        from: env.EMAIL_FROM,
        to: input.to,
        subject,
        html,
        text,
      });

      if (result.error) {
        return {
          delivered: false,
          provider: 'resend',
          reason: 'PROVIDER_ERROR',
          error: result.error.message,
        };
      }

      return {
        delivered: true,
        provider: 'resend',
        ...(result.data?.id ? { messageId: result.data.id } : {}),
      };
    } catch (error) {
      return {
        delivered: false,
        provider: 'resend',
        reason: 'PROVIDER_ERROR',
        error: error instanceof Error ? error.message : 'Resend request failed',
      };
    }
  }

  async sendInvitationEmail(input: InvitationEmailInput): Promise<EmailDeliveryResult> {
    if (!this.resend) {
      if (env.NODE_ENV !== 'test') {
        console.warn(
          `[email] RESEND_API_KEY is not configured; invitation email to ${input.to} was not delivered.`,
        );
      }
      return {
        delivered: false,
        provider: 'resend',
        reason: 'RESEND_NOT_CONFIGURED',
      };
    }

    const roleLabel = input.role === 'COMPANY_ADMIN' ? 'Company Admin' : 'Employee';
    const subject = `${input.inviterName} invited you to join ${input.companyName} on Doodle Clash`;

    const html = wrapEmailLayout(
      `You're invited to ${input.companyName}!`,
      `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">
         <strong>${escapeHtml(input.inviterName)}</strong> has invited you to join <strong>${escapeHtml(input.companyName)}</strong> on Doodle Clash as <strong>${escapeHtml(roleLabel)}</strong>.
       </p>
       <p style="margin:0 0 24px;">
         <a href="${escapeHtml(input.acceptUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:10px;font-size:14px;">Accept Invitation</a>
       </p>
       <p style="margin:0;font-size:13px;line-height:1.5;color:#64748b;">This invitation expires in ${input.expiresHours} hours and must be accepted using <strong>${escapeHtml(input.to)}</strong>.</p>`,
    );

    const text = `${input.inviterName} invited you to join ${input.companyName} on Doodle Clash as ${roleLabel}.\n\nAccept invitation:\n${input.acceptUrl}\n\nThis link expires in ${input.expiresHours} hours and is valid only for ${input.to}.`;

    try {
      const result = await this.resend.emails.send({
        from: env.EMAIL_FROM,
        to: input.to,
        subject,
        html,
        text,
      });

      if (result.error) {
        return {
          delivered: false,
          provider: 'resend',
          reason: 'PROVIDER_ERROR',
          error: result.error.message,
        };
      }

      return {
        delivered: true,
        provider: 'resend',
        ...(result.data?.id ? { messageId: result.data.id } : {}),
      };
    } catch (error) {
      return {
        delivered: false,
        provider: 'resend',
        reason: 'PROVIDER_ERROR',
        error: error instanceof Error ? error.message : 'Resend request failed',
      };
    }
  }
}

export const defaultEmailService = new ResendEmailService();
