"""Single GPU QLoRA SFT followed by preference optimization against frozen SFT scores."""
import json, random, torch, argparse
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig, set_seed
from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training

p=argparse.ArgumentParser()
p.add_argument('--size',choices=['1.5B','7B'],default='1.5B')
p.add_argument('--cases',type=int,default=2000)
args=p.parse_args()
if not torch.cuda.is_available(): raise SystemExit('Select a CUDA GPU runtime first.')
set_seed(5490)
name='Qwen/Qwen2.5-Coder-'+args.size+'-Instruct'
tok=AutoTokenizer.from_pretrained(name)
dtype=torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
model=AutoModelForCausalLM.from_pretrained(name,device_map={'':0},
    quantization_config=BitsAndBytesConfig(load_in_4bit=True,bnb_4bit_quant_type='nf4',
                                        bnb_4bit_compute_dtype=dtype))
model.config.use_cache=False
model=prepare_model_for_kbit_training(model,gradient_checkpointing_kwargs={'use_reentrant':False})
model=get_peft_model(model,LoraConfig(r=8,lora_alpha=16,lora_dropout=0.0,
    task_type='CAUSAL_LM',target_modules=['q_proj','v_proj']))
def data(file):
    return [json.loads(s) for s in open(file+'.jsonl')]
rows=data('train')[:args.cases]
if not rows: raise ValueError('Need training cases')
def prefix(row):
    return tok.apply_chat_template([dict(role='user',content=row['prompt'])],
        tokenize=True,add_generation_prompt=True,return_tensors='pt').to('cuda')
def score(row,key):
    prompt=prefix(row)
    target=tok(row[key],add_special_tokens=False).input_ids+[tok.eos_token_id]
    ids=torch.tensor([target],device='cuda')
    logits=model(input_ids=torch.cat([prompt,ids],1)).logits[:,prompt.size(1)-1:-1].float()
    return -torch.nn.functional.cross_entropy(logits[0],ids[0],reduction='sum')
def margin(row):
    return score(row,'chosen')-score(row,'rejected')
@torch.no_grad()
def evaluate(stage):
    model.eval()
    sample=data('holdout')[:50]
    hits=0
    for row in sample:
        x=prefix(row)
        y=model.generate(input_ids=x,attention_mask=torch.ones_like(x),max_new_tokens=60,
                         do_sample=False,pad_token_id=tok.eos_token_id)
        hits+=tok.decode(y[0,x.size(1):],skip_special_tokens=True).strip()==row['chosen'].strip()
    print(stage,'exact matches',hits,'/',len(sample),flush=True)
evaluate('base')
for stage,lr in [('sft',1e-4),('dpo',5e-6)]:
    random.shuffle(rows)
    if stage=='dpo':
        model.eval()
        with torch.no_grad():
            for row in rows: row['ref']=margin(row).item()
    model.train()
    opt=torch.optim.AdamW([v for v in model.parameters() if v.requires_grad],lr=lr)
    for i,row in enumerate(rows,1):
        loss=-score(row,'chosen') if stage=='sft' else -torch.nn.functional.logsigmoid(.1*(margin(row)-row['ref']))
        if not torch.isfinite(loss): raise ValueError('Nonfinite loss')
        (loss/8).backward()
        if i%8==0 or i==len(rows):
            torch.nn.utils.clip_grad_norm_(model.parameters(),1.)
            opt.step()
            opt.zero_grad()
        if i%100==0: print(stage,i,loss.item(),flush=True)
    model.save_pretrained(stage)
    tok.save_pretrained(stage)
    evaluate(stage)
