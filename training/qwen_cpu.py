"""Fit a binary candidate classifier on frozen Qwen hidden states on CPU."""
import json, torch, numpy as np
from transformers import AutoTokenizer, AutoModel
from sklearn.linear_model import LogisticRegression
from pathlib import Path
torch.set_num_threads(2)
name="Qwen/Qwen2.5-Coder-1.5B-Instruct"
tok=AutoTokenizer.from_pretrained(name)
model=AutoModel.from_pretrained(name,torch_dtype=torch.float32,low_cpu_mem_usage=True,use_safetensors=True).eval()
@torch.inference_mode()
def encode(row,answer):
    prompt=row['prompt'].split('Shop.price(int,int,int,int,int)\n')[-1]
    ids=tok(prompt+'\nProposed repair: '+answer+'\nCorrect?',return_tensors='pt')
    return model(**ids).last_hidden_state[0,-1].float().numpy()
def pairs(file,n):
    rows=[json.loads(s) for s in Path(file+'.jsonl').read_text().splitlines()[:n]]
    return np.stack([[encode(row,row[k]) for k in ['chosen','rejected']] for row in rows])
train=pairs('train',64)
test=pairs('holdout',16)
clf=LogisticRegression(C=.01,max_iter=500).fit(train.reshape(128,-1),[1,0]*64)
scores=clf.decision_function(test.reshape(32,-1)).reshape(16,2)
out=dict(base=name,revision=model.config._commit_hash,weights=clf.coef_[0].tolist(),bias=float(clf.intercept_[0]),train_pairs=64,heldout_pairs=16,correct=int((scores[:,0]>scores[:,1]).sum()))
Path('qwen-head.json').write_text(json.dumps(out))
print('Held-out pair wins',out['correct'],'of 16')
