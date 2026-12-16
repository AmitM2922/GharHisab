import {useState,type FormEvent} from 'react';
import {Eye,EyeOff,LoaderCircle,LockKeyhole} from 'lucide-react';
import {supabase} from '../lib/supabase';
import EditorDialog from './EditorDialog';
import {FormMessage} from './FormMessage';

export default function AuthDialog({close}:{close:()=>void}){
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [visible,setVisible]=useState(false);
 const exit=()=>{if(!busy)close()};

 async function authenticate(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(busy)return;
  setBusy(true);
  setError('');
  try{
   if(!supabase)throw new Error('Configure Supabase before signing in.');
   const result=await supabase.auth.signInWithPassword({email,password});
   if(result.error)throw result.error;
   const role=await supabase.rpc('is_admin');
   if(role.error||!role.data){
    await supabase.auth.signOut();
    throw new Error('This account is not the project administrator.');
   }
   setPassword('');
   close();
  }catch(error){setError(error instanceof Error?error.message:'Login failed')}
  finally{setBusy(false)}
 }

 return <EditorDialog title="Administrator login" closeLabel="Close login" icon={LockKeyhole} onClose={exit} busy={busy} variant="auth-editor">
  <form onSubmit={authenticate} aria-busy={busy||undefined}>
   <div className="form-body">
    <p className="editor-help">Sign in with the administrator account to add and edit project records.</p>
    <fieldset disabled={busy}>
     <label>Email address<input required type="email" autoComplete="username" value={email} onChange={event=>setEmail(event.target.value)}/></label>
     <label>Password
      <div className="password-input editor-password">
       <input required type={visible?'text':'password'} autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)}/>
       <button type="button" className="icon-btn" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(value=>!value)}>
        {visible?<EyeOff size={17} aria-hidden="true"/>:<Eye size={17} aria-hidden="true"/>}
       </button>
      </div>
     </label>
    </fieldset>
    {error&&<FormMessage>{error}</FormMessage>}
   </div>
   <div className="form-footer">
    <button type="submit" className="btn primary full" disabled={busy}>
     {busy?<LoaderCircle size={17} className="spinning" aria-hidden="true"/>:<LockKeyhole size={17} aria-hidden="true"/>}
     {busy?'Signing in…':'Sign in securely'}
    </button>
   </div>
  </form>
 </EditorDialog>;
}
