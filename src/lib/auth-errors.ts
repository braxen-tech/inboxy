/**
 * Supabase Auth returns English messages. Map its error codes (and a few message texts from older
 * versions) to Portuguese for the person on screen.
 */
const BY_CODE: Record<string, string> = {
  user_already_exists: "Já existe uma conta com este e-mail. Entre ou recupere a senha.",
  email_exists: "Já existe uma conta com este e-mail. Entre ou recupere a senha.",
  invalid_credentials: "E-mail ou senha incorretos.",
  email_not_confirmed: "Confirme seu e-mail antes de entrar. Procure a mensagem da Inboxy na sua caixa de entrada.",
  weak_password: "Senha fraca. Use pelo menos 8 caracteres, misturando letras e números.",
  same_password: "A nova senha precisa ser diferente da atual.",
  over_email_send_rate_limit: "Muitos e-mails enviados em pouco tempo. Aguarde alguns minutos e tente de novo.",
  over_request_rate_limit: "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.",
  signup_disabled: "O cadastro está fechado no momento.",
  email_address_invalid: "Este e-mail não é válido. Confira e tente de novo.",
  email_address_not_authorized: "Este e-mail não pode receber mensagens agora. Use outro e-mail.",
  validation_failed: "Confira os dados informados e tente de novo.",
  user_not_found: "Não encontramos uma conta com este e-mail.",
  session_expired: "Sua sessão expirou. Entre de novo.",
  otp_expired: "O link expirou. Peça um novo.",
};

const BY_MESSAGE: Array<[RegExp, string]> = [
  [/already registered|already exists/i, BY_CODE.user_already_exists!],
  [/invalid login credentials/i, BY_CODE.invalid_credentials!],
  [/email not confirmed/i, BY_CODE.email_not_confirmed!],
  [/password should be|weak password/i, BY_CODE.weak_password!],
  [/rate limit|too many/i, BY_CODE.over_request_rate_limit!],
  [/expired/i, BY_CODE.otp_expired!],
];

export const AUTH_ERROR_FALLBACK = "Não foi possível concluir agora. Tente de novo em instantes.";

export function authErrorMessage(error: { code?: string | null; message?: string | null } | null | undefined): string {
  if (!error) return AUTH_ERROR_FALLBACK;
  if (error.code && BY_CODE[error.code]) return BY_CODE[error.code]!;
  const msg = error.message ?? "";
  for (const [re, text] of BY_MESSAGE) if (re.test(msg)) return text;
  return AUTH_ERROR_FALLBACK;
}
