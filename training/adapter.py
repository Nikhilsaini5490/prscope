"""Train a constrained five-token Qwen output adapter. CPU, synthetic inputs only."""
from pathlib import Path
import torch, json, re
from transformers import AutoTokenizer, AutoModelForCausalLM
from torch.nn.functional import cross_entropy, logsigmoid
torch.set_num_threads(2)
torch.manual_seed(5490)
name='Qwen/Qwen2.5-Coder-1.5B-Instruct'
tok=AutoTokenizer.from_pretrained(name)
lm=AutoModelForCausalLM.from_pretrained(name,torch_dtype=torch.float32,low_cpu_mem_usage=True,use_safetensors=True).eval()
labels=[tok.encode(str(i),add_special_tokens=False)[0] for i in range(5)]
head=lm.get_output_embeddings().weight.detach()[labels]
@torch.no_grad()
def encode(row):
    source=row['prompt'].split('Shop.price(int,int,int,int,int)\n')[-1]
    lines=re.findall(r'(?m)^(\d+): +if ',source)
    assert len(lines)==5
    prompt=source+'\nChoose the comparison to change. Number the five if statements 0 to 4 in source order. Answer with one digit: '
    h=lm.model(**tok(prompt,return_tensors='pt')).last_hidden_state[0,-1]
    return h,lines.index(row['chosen'].split('|')[0]),lines.index(row['rejected'].split('|')[0])
def data(file,n):
    rows=[encode(json.loads(s)) for s in Path(file+'.jsonl').read_text().splitlines()[:n]]
    x,y,z=zip(*rows)
    return torch.stack(x),torch.tensor(y),torch.tensor(z)
x,y,z=data('train',96)
v,t,_=data('holdout',32)
a=torch.nn.Parameter(torch.randn(4,x.shape[1])*.001)
b=torch.nn.Parameter(torch.zeros(5,4))
def predict(h): return h@(head+b@a).T
def margin(logits): return logits[range(len(y)),y]-logits[range(len(y)),z]
def evaluate():
    return int((predict(v).argmax(1)==t).sum())
metrics={'base':evaluate()}
for phase in ['sft','dpo']:
    ref=margin(predict(x)).detach()
    opt=torch.optim.AdamW([a,b],lr=.002 if phase=='sft' else .0003)
    for _ in range(80 if phase=='sft' else 20):
        pred=predict(x)
        loss=cross_entropy(pred,y) if phase=='sft' else -logsigmoid(.1*(margin(pred)-ref)).mean()
        assert torch.isfinite(loss)
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_([a,b],1.)
        opt.step()
    metrics[phase]=evaluate()
    Path(phase+'-adapter.json').write_text(json.dumps(dict(base=name,revision=lm.config._commit_hash,token_ids=labels,A=a.tolist(),B=b.tolist(),holdout_hits=metrics,n=32)))
print('Held-out hits / 32',metrics)
