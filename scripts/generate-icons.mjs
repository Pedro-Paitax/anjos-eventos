// Gera os ícones do PWA a partir da logo: `npm run icons`.
// Fonte única: public/brand/logo-senhor-churrasco.svg (ou .png). O desenho não é alterado:
// o script só redimensiona, centraliza e aplica o fundo. Saída: public/icons/ e src/app/favicon.ico.
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const FUNDO = "#702B2C";
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const saida = path.join(raiz, "public/icons");
const fonte = ["svg", "png"]
  .map((ext) => path.join(raiz, `public/brand/logo-senhor-churrasco.${ext}`))
  .find((arquivo) => existsSync(arquivo));

if (!fonte) {
  console.error("Logo não encontrada em public/brand/logo-senhor-churrasco.svg (ou .png). Nada foi gerado.");
  process.exit(1);
}

/** Logo sem a sobra em volta. No SVG, a camada preta é só o retângulo de fundo: sai para o bordô entrar no lugar. */
async function carregarLogo() {
  let entrada = await readFile(fonte);
  if (fonte.endsWith(".svg")) {
    entrada = Buffer.from(entrada.toString("utf8").replace('<path fill="#000000"', '<path fill="none"'));
  }
  return sharp(entrada).ensureAlpha().trim().png().toBuffer({ resolveWithObject: true });
}

const { data: logo, info } = await carregarLogo();

/** Distância do centro ao pixel visível mais distante, em relação à largura da logo. */
async function raioRelativo() {
  const { data, info: i } = await sharp(logo).resize({ width: 600 }).raw().toBuffer({ resolveWithObject: true });
  let maior = 0;
  for (let y = 0; y < i.height; y++) {
    for (let x = 0; x < i.width; x++) {
      if (data[(y * i.width + x) * i.channels + 3] > 16) {
        maior = Math.max(maior, Math.hypot(x + 0.5 - i.width / 2, y + 0.5 - i.height / 2));
      }
    }
  }
  return maior / i.width;
}

/** Quadrado opaco no bordô com a logo centralizada; `largura` é a fração do quadro. */
async function icone(tamanho, largura, { alfa = false } = {}) {
  const w = Math.round(tamanho * largura);
  const redimensionada = await sharp(logo).resize({ width: w, height: Math.round((w * info.height) / info.width) }).toBuffer();
  const composta = await sharp({ create: { width: tamanho, height: tamanho, channels: 3, background: FUNDO } })
    .composite([{ input: redimensionada, gravity: "centre" }])
    .png()
    .toBuffer();
  // Sem canal alfa (o iOS pinta transparência de preto). Só o favicon leva: o Next exige PNG RGBA dentro do .ico.
  const final = alfa ? sharp(composta).ensureAlpha() : sharp(composta).removeAlpha();
  return final.png({ compressionLevel: 9 }).toBuffer();
}

/** ICO com PNGs embutidos (o sharp não grava .ico). */
function ico(imagens) {
  const cabecalho = Buffer.alloc(6 + 16 * imagens.length);
  cabecalho.writeUInt16LE(1, 2);
  cabecalho.writeUInt16LE(imagens.length, 4);
  let posicao = cabecalho.length;
  imagens.forEach(({ tamanho, png }, n) => {
    const base = 6 + 16 * n;
    cabecalho.writeUInt8(tamanho, base);
    cabecalho.writeUInt8(tamanho, base + 1);
    cabecalho.writeUInt16LE(1, base + 4);
    cabecalho.writeUInt16LE(32, base + 6);
    cabecalho.writeUInt32LE(png.length, base + 8);
    cabecalho.writeUInt32LE(posicao, base + 12);
    posicao += png.length;
  });
  return Buffer.concat([cabecalho, ...imagens.map((i) => i.png)]);
}

const LARGURA_NORMAL = 0.84;
// O Android pode recortar em círculo: a área segura é o círculo com 80% do quadro (raio 0,4).
const larguraMaskable = Math.min(0.8, 0.4 / (await raioRelativo()));

await mkdir(saida, { recursive: true });
await writeFile(path.join(saida, "icon-192.png"), await icone(192, LARGURA_NORMAL));
await writeFile(path.join(saida, "icon-512.png"), await icone(512, LARGURA_NORMAL));
await writeFile(path.join(saida, "icon-maskable-512.png"), await icone(512, larguraMaskable));
await writeFile(path.join(saida, "apple-touch-icon.png"), await icone(180, LARGURA_NORMAL));

const favicons = [];
for (const tamanho of [16, 32, 48]) favicons.push({ tamanho, png: await icone(tamanho, 0.94, { alfa: true }) });
await writeFile(path.join(raiz, "src/app/favicon.ico"), ico(favicons));

console.log(`Ícones gerados de ${path.relative(raiz, fonte)} (maskable com a logo em ${Math.round(larguraMaskable * 100)}% da largura).`);
