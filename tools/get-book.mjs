// Downloads the latest rulebook source from SyntycheSRD into the book folder. Git doesn't track that folder.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE = "https://github.com/SkroxiousDM/SyntycheSRD.git";
const book = join(dirname(dirname(fileURLToPath(import.meta.url))), "book");
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();

if (!existsSync(join(book, ".git"))) {
  git("clone", "--quiet", "--depth", "1", "--filter=blob:none", "--sparse", SOURCE, book);
  git("-C", book, "sparse-checkout", "set", "--no-cone", "/docs/2d12System/*.typ");
}
git("-C", book, "fetch", "--quiet", "--depth", "1", "origin", "main");
git("-C", book, "reset", "--quiet", "--hard", "FETCH_HEAD");
console.log(`The book folder now matches SyntycheSRD at ${git("-C", book, "log", "-1", "--format=%h, %cs")}.`);
