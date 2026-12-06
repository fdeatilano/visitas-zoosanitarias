/*
 * Definición del formulario «INFORME DE VISITA ZOOSANITARIA».
 * Reproduce el modelo de referencia (MODELO VISITA ZOOSANITARIA. ANEMBE.pdf).
 *
 * IMPORTANTE: cada inspección guarda una copia de esta definición al crearse,
 * de modo que los informes históricos no cambian aunque se modifique este fichero.
 * Si se cambia el contenido, incrementar "version".
 *
 * Tipos de criterio:
 *   cmd     -> Correcto / Mejorable / Deficiente
 *   yesno   -> Sí / No
 *   presvet -> Riesgo PRESVET (opciones configurables en Ajustes)
 *   sige    -> Sí / No / En elaboración
 * "cond" es la coletilla en negrita del modelo; si existe, el criterio admite "No aplica".
 */
const FORM_DEF = {
  version: '2026.1',
  title: 'INFORME DE VISITA ZOOSANITARIA',
  s1Title: '1. DATOS IDENTIFICATIVOS DE LA EXPLOTACIÓN Y DEL VETERINARIO',
  s1Labels: {
    titular: 'Nombre del Titular / Razón Social:',
    nif: 'NIF / CIF del Titular:',
    rega: 'Código REGA de la Explotación:',
    vetNombre: 'Nombre del Veterinario Actuante:',
    vetColegiado: 'Nº de Colegiado y Provincia:',
    numero: 'Número de Informe de Visita:',
    fecha: 'Fecha de Realización de la Visita:'
  },
  s2Title: '2. CLASIFICACIÓN ZOOTÉCNICA',
  s3Title: '3. EVALUACIÓN HIGIÉNICO-SANITARIA Y DE BIOSEGURIDAD (Art. 5.1 RD 346/2025)',
  blocks: [
    {
      id: 'A', short: 'Sanitarios',
      title: 'A) ASPECTOS SANITARIOS Y MEDIDAS PREVENTIVAS',
      criteria: [
        { id: 'A1', type: 'cmd', text: 'Estado general de sanidad y ausencia de patologías infectocontagiosas clínicas.' },
        { id: 'A2', type: 'cmd', text: 'Búsqueda epizootiológica activa de enfermedades de declaración obligatoria relevantes.' },
        { id: 'A3', type: 'cmd', text: 'Vigilancia de zoonosis comunes y monitorización de alertas sanitarias.' },
        { id: 'A4', type: 'cmd', text: 'Cumplimiento y registro de programas de desparasitación (interna y externa) obligatorios o recomendados.' },
        { id: 'A5', type: 'cmd', text: 'Control y mantenimiento actualizado de programas de vacunación sistemáticos.' }
      ]
    },
    {
      id: 'B', short: 'Manejo e higiene',
      title: 'B) ASPECTOS RELACIONADOS CON EL MANEJO Y LA HIGIENE',
      criteria: [
        { id: 'B1', type: 'cmd', text: 'Higiene de las instalaciones de alojamiento, limpieza y desinfección regular.', cond: '(si procede).' },
        { id: 'B2', type: 'cmd', text: 'Higiene del proceso de ordeño y calidad del almacenamiento de la leche', cond: '(solo producción de leche).' },
        { id: 'B3', type: 'cmd', text: 'Gestión del secado terapéutico o racional y control de mamitis en ordeño', cond: '(solo producción de leche).' },
        { id: 'B4', type: 'cmd', text: 'Manejo sanitario y aislamiento de animales enfermos o sospechosos', bold: '(lotes de cuarentena).' },
        { id: 'B5', type: 'cmd', text: 'Higiene de comederos, pesebres y camas en estabulación', cond: '(si procede).' }
      ]
    },
    {
      id: 'C', short: 'Bioseguridad',
      title: 'C) CUESTIONES RELACIONADAS CON LA BIOSEGURIDAD',
      criteria: [
        { id: 'C1', type: 'cmd', text: 'Control de accesos y vallado perimetral de la explotación ganadera', cond: '(si procede).' },
        { id: 'C2', type: 'cmd', text: 'Protocolo de higiene para vehículos, visitas y personal externo', cond: '(si procede).' },
        { id: 'C3', type: 'cmd', text: 'Suministro de agua limpia, control de calidad analítica del agua de bebida', cond: '(si procede).' },
        { id: 'C4', type: 'cmd', text: 'Almacenamiento higiénico de alimentos y piensos (protegidos de plagas y humedad)', cond: '(si procede).' },
        { id: 'C5', type: 'cmd', text: 'Gestión adecuada, retirada higiénica y almacenamiento temporal de cadáveres (SANDACH).' },
        { id: 'C6', type: 'cmd', text: 'Bioseguridad específica frente a interacciones con fauna silvestre y reservorios (p.ej. tuberculosis).' }
      ]
    },
    {
      id: 'D', short: 'Antimicrobianos',
      title: 'D) TRATAMIENTOS ANTIMICROBIANOS Y USO RACIONAL DE MEDICAMENTOS VETERINARIOS',
      criteria: [
        { id: 'D1', type: 'yesno', text: 'Disponibilidad de autorización del titular para acceso a PRESVET o base autonómica equivalente.' },
        { id: 'D2', type: 'presvet', text: 'Riesgo Sanitario actual según consumo de antibióticos (PRESVET)' },
        { id: 'D3', type: 'cmd', text: 'Libro de registro de tratamientos medicamentosos cumplimentado y conservación de las recetas durante 5 años' },
        { id: 'D4', type: 'cmd', text: 'Almacenamiento seguro, etiquetado y desecho adecuado de los medicamentos veterinarios' }
      ]
    },
    {
      id: 'E', short: 'Bienestar animal',
      title: 'E) ASPECTOS DE BIENESTAR ANIMAL (Modificación RD 348/2000)',
      criteria: [
        { id: 'E1', type: 'cmd', text: 'Estado nutricional adecuado de los animales (ausencia de signos clínicos de malnutrición).' },
        { id: 'E2', type: 'cmd', text: 'Acceso fácil, higiénico y suficiente a agua de bebida apta para el consumo.' },
        { id: 'E3', type: 'cmd', text: 'Condiciones ambientales óptimas de ventilación, humedad y confort térmico.' },
        { id: 'E4', type: 'cmd', text: 'Estado poblacional y densidad de carga ganadera acorde a las normativas de ordenación ganadera.' },
        { id: 'E5', type: 'cmd', text: 'Inexistencia de lesiones o mutilaciones por prácticas sistemáticas no autorizadas administrativamente.' }
      ]
    }
  ],
  sige: {
    title: '4. SIGE (Sistema Integral de Gestión de Explotaciones)',
    subtitle: '(Según el Real Decreto 1053/2022)',
    criterion: { id: 'SIGE', type: 'sige', text: 'Disponibilidad de SIGE', cond: '(si procede)' }
  },
  s5Title: '5. HALLAZGOS DE LA VISITA Y PLAN DE ACCIÓN',
  s51Title: '5.1 DEFICIENCIAS DETECTADAS (Según Art. 5 de la Ley 8/2003 de Sanidad Animal):',
  s52Title: '5.2 PUNTOS DE MEJORA COMPROMETIDOS (A implantar voluntariamente por el ganadero antes de la próxima visita):',
  s53Title: '5.3 RECOMENDACIONES PARA EL USO RACIONAL DE ANTIBIÓTICOS (Derivadas de los datos de consumo de PRESVET):',
  // En el modelo original este apartado también va numerado como "5."
  validationTitle: '5. VALIDACIÓN, COMPROMISO DE CUSTODIA Y SALVAGUARDA JURÍDICA',
  validationText:
    "Las partes firmantes hacen constar expresamente que la labor desarrollada por el veterinario actuante en esta visita se ciñe de forma exclusiva a una evaluación puntual, técnica y objetiva de las condiciones de la explotación en la fecha de la visita. El presente informe representa una 'foto fija' que da cumplimiento a la obligación de visita zoosanitaria del RD 346/2025. La firma del presente documento NO constituye la designación del veterinario actuante como 'Veterinario de Explotación' del titular según los artículos 7 y 8 del citado Real Decreto. Por consiguiente, el veterinario firmante queda eximido de cualquier responsabilidad continuada de dirección sanitaria, asistencia de urgencia ordinaria, actualización continuada de planes sanitarios o elaboración permanente de planes de bienestar, cuya responsabilidad y ejecución de mejoras recae exclusivamente sobre el ganadero titular.",
  custodyText:
    'OBLIGACIÓN DE CUSTODIA: De acuerdo con el Artículo 5.3 del Real Decreto 346/2025, de 22 de abril, tanto el titular de la explotación como el profesional veterinario actuante asumen la obligación legal de conservar una copia del presente informe de visita debidamente firmado por un periodo mínimo de TRES (3) AÑOS, debiendo estar a disposición de la autoridad competente ante cualquier requerimiento o inspección oficial.',
  sigVetTitle: 'FIRMA DEL VETERINARIO CLÍNICO ACTUANTE',
  sigOwnerTitle: 'FIRMA DEL GANADERO / TITULAR DE EXPLOTACIÓN'
};

const CMD_OPTIONS = [
  { v: 'C', label: 'Correcto' },
  { v: 'M', label: 'Mejorable' },
  { v: 'D', label: 'Deficiente' }
];
const YESNO_OPTIONS = [{ v: 'SI', label: 'Sí' }, { v: 'NO', label: 'No' }];
const SIGE_OPTIONS = [{ v: 'SI', label: 'Sí' }, { v: 'NO', label: 'No' }, { v: 'ELAB', label: 'En elaboración' }];

/* Valores por defecto de los aspectos pendientes de definición (editables en Ajustes) */
const DEFAULT_ZOOTECNIA = [
  'Bovino – Reproducción para producción de leche',
  'Bovino – Reproducción para producción de carne',
  'Bovino – Reproducción mixta',
  'Bovino – Cebo o cebadero',
  'Bovino – Recría de novillas',
  'Ovino / Caprino – Reproducción para producción de leche',
  'Ovino / Caprino – Reproducción para producción de carne',
  'Ovino / Caprino – Cebo o cebadero',
  'Porcino – Producción y reproducción',
  'Porcino – Cebo',
  'Équidos',
  'Aves',
  'Explotación de autoconsumo',
  'Pastos comunales / trashumancia'
];
const DEFAULT_PRESVET = ['Bajo', 'Medio', 'Alto', 'Muy alto', 'Sin datos disponibles'];

function allCriteria(def) {
  const list = [];
  def.blocks.forEach(b => b.criteria.forEach(c => list.push({ ...c, block: b.id })));
  list.push({ ...def.sige.criterion, block: 'SIGE' });
  return list;
}
