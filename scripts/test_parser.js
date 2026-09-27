const fs = require('fs');
const path = require('path');
const configPath = path.join(process.env.LOCALAPPDATA || '', 'hermes', 'config.yaml');
const text = fs.readFileSync(configPath, 'utf8');

function parseAliases(yamlText) {
  const lines = yamlText.split(/\r?\n/);
  const aliases = {};
  let inAliases = false;
  let indent = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const match = line.match(/^(\s*)(aliases|model_aliases):\s*$/);
    if (match) {
      inAliases = true;
      indent = match[1].length;
      continue;
    }

    if (inAliases) {
      const lineIndent = line.search(/\S/);
      if (lineIndent <= indent) {
        inAliases = false;
        // Don't continue because this line might be another aliases:
        const nextMatch = line.match(/^(\s*)(aliases|model_aliases):\s*$/);
        if (nextMatch) {
          inAliases = true;
          indent = nextMatch[1].length;
        }
        continue;
      }
      const entry = trimmed.match(/^([a-zA-Z0-9_\-\.]+):\s*(.+)$/);
      if (entry) {
        aliases[entry[1]] = entry[2].replace(/^["']|["']$/g, '').trim();
      }
    }
  }
  return aliases;
}

console.log('Parsed aliases:', parseAliases(text));
