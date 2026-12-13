const { createWriteStream } = require('node:fs');
const { copyFile, mkdir, readFile, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { finished } = require('node:stream/promises');
const PDFDocument = require('pdfkit');

async function main() {
  const output = resolve(
    process.argv[2] ?? join(tmpdir(), 'wayora-evaluation-media'),
  );
  const source = resolve(__dirname, '../../frontend/public/seed/evaluation');
  await mkdir(output, { recursive: true });
  const names = ['courtyard-cairo', 'lantern-cairo', 'west-bank-luxor'].flatMap(
    (slug) => [`${slug}/exterior.jpg`, `${slug}/room.jpg`],
  );
  await Promise.all(
    names.map((name, index) =>
      copyFile(join(source, name), join(output, `image-${index + 1}.jpg`)),
    ),
  );
  const jpg = await readFile(join(source, names[0]));
  await writeFile(join(output, 'valid.jpg'), jpg);
  await writeFile(
    join(output, 'big.jpg'),
    Buffer.concat([jpg, Buffer.alloc(5 * 1024 * 1024)]),
  );
  await copyFile(
    join(source, 'papyrus-air.jpg'),
    join(output, 'airline-logo.jpg'),
  );
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZkAAAAASUVORK5CYII=',
    'base64',
  );
  await writeFile(join(output, 'valid.png'), png);
  const pdf = new PDFDocument();
  const file = createWriteStream(join(output, 'doc.pdf'));
  pdf.pipe(file);
  pdf.text('WAYORA upload validation fixture.');
  pdf.end();
  await finished(file);
  console.log(output);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
