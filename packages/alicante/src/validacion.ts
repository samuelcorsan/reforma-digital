// Validación de los argumentos comunes de las herramientas: fechas AAAA-MM-DD y límites no
// negativos, con los mensajes del contrato de origen (internal/mcp/args.go, commit d94f25c).
import { SourceError } from '@reforma-digital/mcp/comun';

export function fechaValida(valor: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (match === null) return null;
  const anio = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  if (mes < 1 || mes > 12 || dia < 1) return null;
  const bisiesto = (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
  const diasMes = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const cupo = diasMes[mes - 1];
  if (cupo === undefined || dia > cupo) return null;
  return valor;
}

export function parseFecha(raw: string, campo: string): string {
  const fecha = fechaValida(raw);
  if (fecha === null) {
    throw new SourceError(
      `El argumento «${campo}» ${JSON.stringify(raw)} no es una fecha: usa el formato AAAA-MM-DD.`,
    );
  }
  return fecha;
}

export function validarLimite(cantidad: number, campo: string): void {
  if (cantidad < 0) {
    throw new SourceError(
      `El argumento «${campo}» no admite números negativos: usa un número de resultados positivo, o cero para no limitar.`,
    );
  }
}
