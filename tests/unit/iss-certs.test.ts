import { copyFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { rootCertificates } from "node:tls";
import { describe, expect, it } from "vitest";
import { loadMintsifryCerts, MINTSIFRY_ROOT_SHA256 } from "@/lib/market/iss-tls";

const CERTS = path.resolve(__dirname, "../../certs");

describe("сертификаты Минцифры в certs/", () => {
  it("загружаются, отпечаток корневого совпадает с зашитым в коде", () => {
    const pems = loadMintsifryCerts(CERTS);
    expect(pems).toHaveLength(2);
    expect(MINTSIFRY_ROOT_SHA256).toMatch(/^D2:6D:2D:02/);
  });

  it("подменённый корневой — отказ", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "certs-"));
    // Вместо корневого Минцифры кладём выпускающий (другой сертификат с валидной структурой)
    copyFileSync(path.join(CERTS, "russian_trusted_sub_ca_2024.pem"), path.join(dir, "russian_trusted_root_ca.pem"));
    copyFileSync(path.join(CERTS, "russian_trusted_sub_ca_2024.pem"), path.join(dir, "russian_trusted_sub_ca_2024.pem"));
    expect(() => loadMintsifryCerts(dir)).toThrow(/Отпечаток корневого/);
  });

  it("выпускающий, не подписанный корневым Минцифры, — отказ", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "certs-"));
    copyFileSync(path.join(CERTS, "russian_trusted_root_ca.pem"), path.join(dir, "russian_trusted_root_ca.pem"));
    // Настоящий, но чужой сертификат — любой корневой из стандартного хранилища Node
    writeFileSync(path.join(dir, "russian_trusted_sub_ca_2024.pem"), rootCertificates[0]);
    expect(() => loadMintsifryCerts(dir)).toThrow(/не подписан корневым/);
  });
});
