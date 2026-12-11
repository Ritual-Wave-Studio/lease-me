// Contrato con Jacobs (investigador privado de la casa RWS). Espejo de lo que devuelven sus
// tools buscar_anuncios, leer_anuncio y senales_de_riesgo. Si Jacobs cambia, se cambia aquí
// primero; el cliente valida cada respuesta y una que no cuadra es un error declarado.
import { z } from "zod";

export const Portal = z.enum(["inmuebles24", "lamudi", "vivanuncios", "pincali", "trovit", "facebook"]);
export type Portal = z.infer<typeof Portal>;

export const Filtros = z.object({
  max_price: z.number(),
  beds: z.number().nullish(),
  baths: z.number().nullish(),
  min_m2: z.number().nullish(),
});
export type Filtros = z.infer<typeof Filtros>;

export const Evidencia = z.object({
  field: z.string(),
  value: z.string(),
  quote: z.string().optional(),
  apiSource: z.string().optional(),
});

const num = z.number().nullable();
const txt = z.string().nullable();
const bool = z.boolean().nullable();

export const JacobsAnuncio = z.object({
  source: Portal,
  sourceId: z.string(),
  url: z.string(),
  title: txt, price: num, maintenance: num, deposit: num, m2: num, beds: num, baths: num, parking: num,
  colonia: txt, alcaldia: txt, street: txt, description: txt, phone: txt, publisher: txt, publishedAt: txt,
  petsAllowed: bool, furnished: bool, requiresAval: bool,
  evidence: z.array(Evidencia),
});
export type JacobsAnuncio = z.infer<typeof JacobsAnuncio>;

export const EstadoMotor = z.object({
  estado: z.enum(["ok", "fallo", "bloqueado", "omitido", "sin_resultados", "en_curso"]),
  motivo: z.string().optional(),
  costo_usd: z.number(),
});
export const ProviderStatus = z.record(z.string(), EstadoMotor);

export const JacobsError = z.object({
  error: z.object({
    codigo: z.enum(["tope_llamada", "tope_diario", "proveedor", "entrada"]),
    motivo: z.string(),
    costo_usd: z.number(),
  }),
});
export type JacobsError = z.infer<typeof JacobsError>;

export const BuscarAnunciosIn = z.object({
  colonia: z.string().min(2),
  portal: Portal,
  filtros: Filtros,
  alcaldia: z.string().nullish(),
  centro: z.object({ lat: z.number(), lng: z.number() }).nullish(),
  max: z.number().int().min(1).max(30).optional(),
  max_costo_usd: z.number().min(0).max(0.25).optional(),
  plazo_s: z.number().min(5).max(45).optional(),
});
export type BuscarAnunciosIn = z.infer<typeof BuscarAnunciosIn>;

export const BuscarAnunciosOut = z.object({
  anuncios: z.array(JacobsAnuncio),
  parcial: z.boolean(),
  citas_descartadas: z.number(),
  provider_status: ProviderStatus,
  costo_usd: z.number(),
  url_listado: z.string().nullable(),
  costo_modelo_usd: z.number().optional(),
  costo_directo_usd: z.number().optional(),
  avisos: z.array(z.string()).optional(),
});
export type BuscarAnunciosOut = z.infer<typeof BuscarAnunciosOut>;

export const LeerAnuncioIn = z.object({ url: z.string(), portal: Portal, max_costo_usd: z.number().optional() });
export type LeerAnuncioIn = z.infer<typeof LeerAnuncioIn>;
export const LeerAnuncioOut = z.object({
  anuncio: JacobsAnuncio.nullable(),
  parcial: z.boolean(),
  citas_descartadas: z.number(),
  provider_status: ProviderStatus,
  costo_usd: z.number(),
  costo_modelo_usd: z.number().optional(),
  costo_directo_usd: z.number().optional(),
});
export type LeerAnuncioOut = z.infer<typeof LeerAnuncioOut>;

export const SenalesRiesgoIn = z.object({
  title: z.string().min(3),
  phone: z.string().nullish(),
  frases: z.array(z.string()).max(3).optional(),
  url_propia: z.string().nullish(),
  max_costo_usd: z.number().optional(),
});
export type SenalesRiesgoIn = z.infer<typeof SenalesRiesgoIn>;
export const Senal = z.object({
  tipo: z.enum(["telefono_repetido", "texto_repetido", "reporte_fraude"]),
  detalle: z.string(),
  url: z.string(),
  quote: z.string(),
});
export const SenalesRiesgoOut = z.object({
  senales: z.array(Senal),
  provider_status: ProviderStatus,
  costo_usd: z.number(),
  costo_directo_usd: z.number().optional(),
});
export type SenalesRiesgoOut = z.infer<typeof SenalesRiesgoOut>;
