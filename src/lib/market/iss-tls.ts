// Доверие к сертификату Минцифры — ТОЛЬКО для запросов к iss.moex.com.
//
// С ноября 2026 iss.moex.com отдаёт сертификат удостоверяющего центра Минцифры
// («Russian Trusted Root CA» → «Russian Trusted Sub CA»), которого нет в стандартном хранилище Node.
// Не трогаем хранилище процесса (никаких NODE_EXTRA_CA_CERTS и NODE_TLS_REJECT_UNAUTHORIZED):
// отдельный undici-dispatcher с ca = стандартные корневые + сертификаты Минцифры, и он используется
// только функцией issFetch, которая отказывается ходить на любой другой хост.
// Откуда сертификаты и как их обновить — certs/README.md.

import { createHash, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { rootCertificates } from "node:tls";
import { Agent, fetch as undiciFetch, type RequestInit } from "undici";

export const ISS_HOST = "iss.moex.com";

/** Отпечаток SHA-256 корневого сертификата Минцифры (certs/russian_trusted_root_ca.pem). */
export const MINTSIFRY_ROOT_SHA256 =
  "D2:6D:2D:02:31:B7:C3:9F:92:CC:73:85:12:BA:54:10:35:19:E4:40:5D:68:B5:BD:70:3E:97:88:CA:8E:CF:31";

const CERT_FILES = ["russian_trusted_root_ca.pem", "russian_trusted_sub_ca_2024.pem"];

function sha256Fingerprint(pem: string) {
  const der = new X509Certificate(pem).raw;
  return createHash("sha256")
    .update(der)
    .digest("hex")
    .toUpperCase()
    .match(/.{2}/g)!
    .join(":");
}

/** Читает сертификаты из certs/ и сверяет отпечаток корневого (защита от подмены файла). */
export function loadMintsifryCerts(dir = path.resolve(process.cwd(), "certs")): string[] {
  const pems = CERT_FILES.map((f) => readFileSync(path.join(dir, f), "utf8"));
  const rootFp = sha256Fingerprint(pems[0]);
  if (rootFp !== MINTSIFRY_ROOT_SHA256) {
    throw new Error(`Отпечаток корневого сертификата Минцифры не совпадает: ${rootFp}`);
  }
  // Выпускающий должен быть подписан именно этим корневым
  if (!new X509Certificate(pems[1]).verify(new X509Certificate(pems[0]).publicKey)) {
    throw new Error("Выпускающий сертификат Минцифры не подписан корневым из certs/");
  }
  return pems;
}

let dispatcher: Agent | undefined;

/** Dispatcher только для ISS: стандартные корневые + Минцифры. Создаётся лениво. */
export function issDispatcher(): Agent {
  dispatcher ??= new Agent({ connect: { ca: [...rootCertificates, ...loadMintsifryCerts()] } });
  return dispatcher;
}

/** fetch только к https://iss.moex.com — с расширенным доверием. Любой другой адрес — ошибка. */
export function issFetch(url: string, init: RequestInit = {}) {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.hostname !== ISS_HOST) {
    throw new Error(`issFetch: только https://${ISS_HOST}, а не ${u.protocol}//${u.hostname}`);
  }
  return undiciFetch(u, { ...init, dispatcher: issDispatcher() });
}
