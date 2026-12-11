// Monta a pasta plugin/ que o Claude instala: a skill com os dados ao lado dela.
// Rode depois de mudar a skill, cnae/, regras/, dados/ ou solucoes/: node scripts/empacotar.mjs
import { copyFileSync, readdirSync, rmSync, mkdirSync, writeFileSync, statSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Aumente a cada versão publicada: quem instalou só recebe a atualização quando este número muda.
const version = "1.0.4";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const plugin = join(raiz, "plugin");
const skill = join(plugin, "skills", "cnae-facil");

// cpSync recursivo derruba o Node 24 no Windows quando o caminho tem acento; copia arquivo por arquivo.
const copiar = (de, para) => {
  if (!statSync(de).isDirectory()) return copyFileSync(de, para);
  mkdirSync(para, { recursive: true });
  for (const nome of readdirSync(de)) copiar(join(de, nome), join(para, nome));
};

rmSync(plugin, { recursive: true, force: true });
// O diretório da Anthropic só aceita .md (além de plugin.json e do ícone) de organizações não verificadas,
// por isso os .json de dados/ ficam fora: a situação de MEI e Simples já está em cnae/.
mkdirSync(skill, { recursive: true });
mkdirSync(join(plugin, ".claude-plugin"));

copiar(join(raiz, ".claude", "skills", "cnae-facil", "SKILL.md"), join(skill, "SKILL.md"));
for (const pasta of ["regras", "solucoes"]) copiar(join(raiz, pasta), join(skill, pasta));

// O diretório só aceita até 500 KiB de texto de organizações não verificadas, e cnae/ completo tem ~2 MB.
// O plugin leva um índice enxuto: código, descrição, MEI e Simples de cada subclasse, sem a lista de atividades.
// O pacote .zip da Release e o repositório continuam com cnae/ completo.
const indice = ["# Índice enxuto da CNAE 2.3", "", "Versão enxuta para o plugin: as 1.332 subclasses com MEI e Simples Nacional, sem a lista de atividades. A lista completa está no repositório CNAE Fácil.", ""];
for (const arq of readdirSync(join(raiz, "cnae")).filter(f => /^\d{2}-.*\.md$/.test(f)).sort()) {
  for (const l of readFileSync(join(raiz, "cnae", arq), "utf8").split("\n")) {
    let m;
    if ((m = /^# Divisão (\d{2}): (.*)/.exec(l))) indice.push("", `## ${m[1]} ${m[2]}`, "");
    else if ((m = /^#### (\S+): (.*)/.exec(l))) indice.push(`- ${m[1]} ${m[2].trim()}`);
    else if ((m = /^- Simples Nacional: (\*\*)?(\p{L}+)/u.exec(l))) indice[indice.length - 1] += ` · Simples: ${m[2]}`;
    else if ((m = /^- MEI: (.*)/.exec(l))) indice[indice.length - 1] += ` · MEI: ${m[1].replace(/\*\*/g, "")}`;
  }
}
mkdirSync(join(skill, "cnae"));
writeFileSync(join(skill, "cnae", "indice.md"), indice.join("\n") + "\n");

writeFileSync(join(plugin, ".claude-plugin", "plugin.json"), JSON.stringify({
  name: "cnae-facil",
  displayName: "CNAE Fácil",
  version,
  description: "Recomenda os CNAEs corretos para o CNPJ de qualquer negócio e o enquadramento que paga menos imposto dentro da lei (MEI, Simples Nacional, Fator R), com dados oficiais do IBGE e da Receita Federal.",
  // Sem homepage, repository nem author.url: o diretório recusa endereços web nos arquivos do plugin.
  author: { name: "Lucasp74" },
  license: "MIT",
  keywords: ["cnae", "cnpj", "mei", "simples-nacional", "empreendedorismo", "brasil"],
}, null, 2) + "\n");
// O portal do diretório da Anthropic acha o ícone por este caminho, sem precisar do campo "icon".
copiar(join(raiz, "assets", "icone.png"), join(plugin, ".claude-plugin", "icon.png"));

writeFileSync(join(plugin, "README.md"), `# CNAE Fácil

Plugin que ajuda empreendedores de qualquer ramo a escolher os códigos CNAE certos para o CNPJ e o enquadramento tributário que paga menos imposto dentro da lei: MEI, anexo do Simples Nacional e Fator R.

## O que ele faz

A skill \`cnae-facil\` entende o negócio, encontra os códigos nas 1.332 subclasses da CNAE 2.3 do IBGE, confere se cada código pode ser MEI e se é permitido no Simples Nacional, segundo a Resolução CGSN 140/2018, e recomenda o CNAE principal, os secundários e o regime mais barato que a lei permite. Ela nunca indica um código que não descreva a atividade real.

## Como usar

Pergunte em português, por exemplo: "Vou abrir uma padaria que fabrica e vende pão. Qual CNAE uso e como pago menos imposto?". A skill é ativada sozinha quando o assunto é CNAE, CNPJ, MEI ou Simples Nacional.

## Configuração

Nenhuma. O plugin não usa chaves, senhas nem conexões externas: todos os dados oficiais estão dentro dele.

## Aviso

As recomendações são informativas e não substituem um contador. Licença MIT.
`);

// O diretório recusa plugin com endereço web, passo de instalação ou comando no texto.
// Para de vez se algum arquivo do plugin tiver um deles, antes de publicar uma versão que seria recusada.
const proibido = /https?:\/\/|www\.|\b[\w-]+\.(?:com|org|net|io|gov)(?:\.br)?\b|\bdownload|\.zip\b|`(?:grep|node|npm|npx|git|claude|curl|\/)[^`]*`/i;
const verificar = d => readdirSync(d).forEach(n => {
  const p = join(d, n);
  if (statSync(p).isDirectory()) return verificar(p);
  if (n.endsWith(".png")) return;
  readFileSync(p, "utf8").split("\n").forEach((l, i) => {
    const m = proibido.exec(l);
    if (m) { console.error(`ERRO: ${p}:${i + 1} tem "${m[0]}" (endereço web ou comando).`); process.exit(1); }
  });
});
verificar(plugin);
// Conferências: o índice tem todas as subclasses e o texto do plugin cabe no limite do diretório.
const texto = d => readdirSync(d).reduce((s, n) => {
  const p = join(d, n);
  return s + (statSync(p).isDirectory() ? texto(p) : n.endsWith(".png") ? 0 : statSync(p).size);
}, 0);
const subclasses = indice.filter(l => l.startsWith("- ")).length;
const kib = texto(plugin) / 1024;
if (subclasses !== 1332 || kib > 500) { console.error(`ERRO: ${subclasses} subclasses no índice, ${kib.toFixed(0)} KiB de texto (limite 500).`); process.exit(1); }
console.log(`plugin/ montado (versão ${version}): ${subclasses} subclasses, ${kib.toFixed(0)} KiB de texto.`);
