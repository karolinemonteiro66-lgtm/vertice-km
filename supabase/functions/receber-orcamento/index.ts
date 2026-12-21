import { createClient } from "npm:@supabase/supabase-js@2";
const response = (body: string, status: number, headers: Record<string,string>={}) =>
  new Response(status===204||status===205||status===304?null:body,{status,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store",...headers}});
Deno.serve(async(req:Request)=>{
  const origin=req.headers.get("origin")??"";
  const allowed=(Deno.env.get("ALLOWED_ORIGINS")??"").split(",").map(x=>x.trim()).filter(Boolean);
  const cors=allowed.includes(origin)?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"content-type, apikey, authorization","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"}:{};
  if(!allowed.includes(origin))return response("Origem não autorizada",403);
  if(req.method==="OPTIONS")return response("",204,cors);
  if(req.method!=="POST")return response("Método não permitido",405,cors);
  if(Deno.env.get("VERTICE_RECEBIMENTO_ATIVO")!=="true")return response("Recebimento não habilitado",503,cors);
  const secret=Deno.env.get("TURNSTILE_SECRET_KEY");
  const hostnames=(Deno.env.get("TURNSTILE_HOSTNAMES")??"").split(",").map(x=>x.trim()).filter(Boolean);
  const url=Deno.env.get("SUPABASE_URL");
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const salt=Deno.env.get("VERTICE_RATE_SALT");
  if(!secret||!hostnames.length||!url||!key||!salt||salt.length<24)return response("Configuração incompleta",503,cors);
  if(Number(req.headers.get("content-length")??0)>30000)return response("Solicitação muito grande",413,cors);
  let input:any;try{input=await req.json()}catch{return response("JSON inválido",400,cors)}
  const id=input?.id,dados=input?.dados,token=input?.turnstileToken;
  if(typeof id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return response("Identificador inválido",400,cors);
  if(!dados||typeof dados!=="object"||Array.isArray(dados)||JSON.stringify(dados).length>20000)return response("Dados inválidos",400,cors);
  if(!Array.isArray(dados.servicos)||dados.servicos.length<1||dados.servicos.length>7)return response("Serviços inválidos",400,cors);
  if(typeof token!=="string"||token.length<10||token.length>3000)return response("Verificação ausente",400,cors);
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const ip=(req.headers.get("cf-connecting-ip")??req.headers.get("x-forwarded-for")?.split(",")[0]??"unknown").trim();
  const bytes=new TextEncoder().encode(salt+":"+ip);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).map(b=>b.toString(16).padStart(2,"0")).join("");
  const limit=await db.rpc("vertice_limitar",{p_chave:hash,p_max:5,p_janela:3600});
  if(limit.error)return response("Controle de segurança indisponível",503,cors);
  if(!limit.data)return response("Limite de tentativas atingido",429,cors);
  const verification=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
    method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({secret,response:token,remoteip:ip})
  }).then(r=>r.json()).catch(()=>null);
  if(!verification?.success||!hostnames.includes(verification.hostname))return response("Verificação de segurança inválida",403,cors);
  const existing=await db.from("solicitacoes_vertice").select("id").eq("id",id).maybeSingle();
  if(existing.error)return response("Falha de consulta",503,cors);
  if(existing.data)return response(id,201,cors);
  const saved=await db.from("solicitacoes_vertice").insert({id,dados});
  if(saved.error){
    if(saved.error.code==="23505")return response(id,201,cors);
    return response("Falha ao salvar solicitação",503,cors);
  }
  return response(id,201,cors);
});