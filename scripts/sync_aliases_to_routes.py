import os

configs = [
    r'C:\Users\zenabyss\AppData\Local\hermes\config.yaml',
    r'C:\Users\zenabyss\AppData\Local\hermes\profiles\zena\config.yaml'
]

qwen_gemma_routes = """        qwen:
          model: "qwen/qwen3.8-27b"
          provider: "lmstudio"
          base_url: "http://127.0.0.1:1234/v1"
        gemma:
          model: "google/gemma-4-26b-a4b"
          provider: "lmstudio"
          base_url: "http://127.0.0.1:1234/v1"
"""

for cfg in configs:
    if not os.path.exists(cfg):
        continue
    with open(cfg, 'r', encoding='utf-8') as f:
        content = f.read()
    
    # check if 'qwen:' already under model_routes
    mr_idx = content.find('model_routes:')
    if mr_idx == -1:
        print('model_routes not found in:', cfg)
        continue
    
    mr_part = content[mr_idx:]
    if 'qwen:' in mr_part and 'gemma:' in mr_part:
        print('qwen & gemma already exist in model_routes:', cfg)
        continue

    newline_idx = content.find('\n', mr_idx) + 1
    new_content = content[:newline_idx] + qwen_gemma_routes + content[newline_idx:]
    with open(cfg, 'w', encoding='utf-8') as f:
        f.write(new_content)
    print('Successfully added qwen & gemma to model_routes in:', cfg)
