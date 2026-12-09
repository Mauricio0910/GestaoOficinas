// Recuperação independente caso a interface principal não inicialize.
import { recuperarSenhaFirebase } from './auth-firebase.js';
document.addEventListener('DOMContentLoaded', () => {
  const button=document.getElementById('btnEsqueciSenha');
  const field=document.getElementById('loginEmail');
  const notice=document.getElementById('loginMensagem');
  if(!button||!field||!notice)return;
  // O aplicativo principal instala seu próprio manipulador. Evita chamadas duplicadas.
  if(window.__gestaoLoginInitialized)return;
  button.addEventListener('click',async()=>{
    if(window.__gestaoLoginInitialized)return;
    const email=field.value.trim();
    if(!email){notice.textContent='Informe o e-mail do usuário e clique novamente.';return;}
    button.disabled=true;
    notice.textContent='Solicitando recuperação de senha...';
    try{
      await recuperarSenhaFirebase(email);
      notice.textContent='Se o endereço estiver registrado, o Firebase enviará um link de recuperação. Confira também o spam.';
    }catch(e){
      notice.textContent='Não foi possível solicitar a recuperação: '+(e?.code||e?.message||'Erro de conexão');
    }finally{button.disabled=false;}
  });
});
