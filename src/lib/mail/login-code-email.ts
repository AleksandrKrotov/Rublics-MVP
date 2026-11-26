/** Письмо с кодом входа: тема, текст и HTML. Чистая функция — для сервера, скрипта и тестов. */

export const LOGIN_CODE_SUBJECT = "Код для входа в Рубликс";

function minutesWord(n: number) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return "минуту";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "минуты";
  return "минут";
}

export function loginCodeEmail(code: string, ttlSeconds: number) {
  if (!/^\d+$/.test(code)) throw new Error("Код входа должен состоять из цифр");
  const minutes = Math.max(1, Math.round(ttlSeconds / 60));
  const validity = `Код действует ${minutes} ${minutesWord(minutes)}.`;
  const ignore = "Если вы не запрашивали код, просто проигнорируйте письмо.";

  const text = [`Ваш код для входа в Рубликс:`, "", code, "", validity, "", ignore].join("\n");

  const html = `<!doctype html>
<html lang="ru">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${LOGIN_CODE_SUBJECT}</title></head>
<body style="margin:0;padding:24px;background:#f4f5f7;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#111827">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px">
    <tr><td style="padding:32px 28px">
      <p style="margin:0 0 16px;font-size:16px">Ваш код для входа в Рубликс:</p>
      <p style="margin:0 0 20px;font-size:40px;line-height:1.2;font-weight:700;letter-spacing:8px;font-family:'SFMono-Regular',Menlo,Consolas,monospace">${code}</p>
      <p style="margin:0 0 12px;font-size:15px">${validity}</p>
      <p style="margin:0;font-size:14px;color:#6b7280">${ignore}</p>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject: LOGIN_CODE_SUBJECT, text, html };
}
