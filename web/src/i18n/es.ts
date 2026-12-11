export const es = {
  app_name: "Lease.me",
  step_lugares: "Lugares",
  step_ficha: "Ficha",
  step_mision: "Misión",
  step_cartas: "Cartas",
  step_expediente: "Expediente",
  not_stated: "no dice",
  blue_tradeoff: "Ahorras {savings} al mes a cambio de {minutes} min más por viaje",
} as const;

export type TextKey = keyof typeof es;
