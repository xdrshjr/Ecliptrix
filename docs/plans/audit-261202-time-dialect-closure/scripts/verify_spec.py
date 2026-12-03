import io
import re

path = 'docs/plans/audit-261202-time-dialect-closure/spec.md'
text = io.open(path, encoding='utf-8').read()
print('bytes:', len(text.encode('utf-8')))
print('lines:', len(text.splitlines()))
print('CJK chars:', len(re.findall(r'[\u4e00-\u9fff]', text)))

required = [
    '概述', '技术设计', '文件', '接口设计', '数据模型', '测试', '风险',
]
print('---- sections ----')
for line in text.splitlines():
    if line.startswith('## '):
        print(' ', line)

missing = [r for r in required if r not in text]
print('missing required topics:', missing or 'none')
