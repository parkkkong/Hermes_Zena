import os

p = r'C:\Users\zenabyss\AppData\Local\hermes\config.yaml'
lines = open(p, 'r', encoding='utf-8').readlines()

# 1. Clean up lines 1093-1102 if they contain qwen/gemma
new_lines = []
skip = False
for i, line in enumerate(lines):
    if i < 1200:
        if 'qwen:' in line and 'model: "qwen/qwen3.8-27b"' in (lines[i+1] if i+1 < len(lines) else ''):
            skip = True
        if skip:
            if line.strip().startswith('#'):
                skip = False
            else:
                continue
    new_lines.append(line)

lines = new_lines

# 2. Find real model_routes (after platforms:)
mr_idx = -1
in_platforms = False
for i, line in enumerate(lines):
    if line.strip() == 'platforms:':
        in_platforms = True
    if in_platforms and line.strip() == 'model_routes:':
        mr_idx = i
        break

print('Real model_routes found at line:', mr_idx + 1)
if mr_idx != -1:
    qwen_gemma = [
        '        qwen:\n',
        '          model: "qwen/qwen3.8-27b"\n',
        '          provider: "lmstudio"\n',
        '          base_url: "http://127.0.0.1:1234/v1"\n',
        '        gemma:\n',
        '          model: "google/gemma-4-26b-a4b"\n',
        '          provider: "lmstudio"\n',
        '          base_url: "http://127.0.0.1:1234/v1"\n'
    ]
    # Check if already present after mr_idx
    existing_block = "".join(lines[mr_idx:mr_idx+30])
    if 'qwen:' not in existing_block:
        for offset, q_line in enumerate(qwen_gemma):
            lines.insert(mr_idx + 1 + offset, q_line)
        print('Inserted qwen & gemma under real model_routes!')

with open(p, 'w', encoding='utf-8') as f:
    f.writelines(lines)

print('Updated config.yaml successfully!')
