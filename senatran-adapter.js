// Apenas validação local. A consulta oficial SENATRAN exige backend autorizado.
export function validarIdentificacaoVeicular({placa='',chassi='',renavam=''}={}) {
 const p=String(placa).toUpperCase().replace(/[^A-Z0-9]/g,'');
 const c=String(chassi).toUpperCase().replace(/\s/g,'');
 const r=String(renavam).replace(/\D/g,'');
 const erros=[];
 if(p&&!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(p))erros.push('Formato de placa inválido');
 if(c&&(c.length!==17||/[IOQ]/.test(c)))erros.push('Chassi deve ter 17 caracteres sem I, O ou Q');
 if(r&&r.length!==11)erros.push('Renavam deve possuir 11 dígitos');
 return {placa:p,chassi:c,renavam:r,erros,consultaOficial:false};
}
export async function consultarSenatran() {
 throw Error('Consulta SENATRAN indisponível: necessária autorização oficial e backend credenciado.');
}