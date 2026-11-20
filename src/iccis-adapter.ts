import type { ProjectInput } from './academic-service.js';
import { notFound } from './errors.js';

// What the ICCIS exposes: its own names, codes and date format.
export interface IccisRecord {
  codigo: string;
  nombre: string;
  resumen: string;
  lineaInvestigacion: string;
  fechaInicio: string; // DD/MM/YYYY
}

// Adaptee: stands for the ICCIS system, which the UES cannot change.
export class IccisCatalog {
  private readonly registros: IccisRecord[] = [
    {
      codigo: 'ICCIS-001',
      nombre: 'Plantas medicinales de la triple frontera',
      resumen: 'Inventario de especies con uso medicinal en Leticia, Tabatinga y Santa Rosa',
      lineaInvestigacion: 'Etnobotánica',
      fechaInicio: '02/11/2026',
    },
    {
      codigo: 'ICCIS-002',
      nombre: 'Calidad del agua en comunidades ribereñas',
      resumen: 'Muestreo y análisis del agua de consumo en el río Amazonas',
      lineaInvestigacion: 'Salud pública',
      fechaInicio: '16/11/2026',
    },
  ];

  consultarProyecto(codigo: string): IccisRecord | undefined {
    return this.registros.find((r) => r.codigo === codigo);
  }
}

// Target: what the UES backend expects from any source of projects.
export type ProjectDraft = Required<Pick<ProjectInput, 'title' | 'description' | 'startDate'>>;

export interface ProjectCatalog {
  find(code: string): ProjectDraft;
}

// Object Adapter: holds the adaptee and translates its interface.
export class IccisCatalogAdapter implements ProjectCatalog {
  constructor(private readonly catalog = new IccisCatalog()) {}

  find(code: string): ProjectDraft {
    const record = this.catalog.consultarProyecto(code.trim().toUpperCase());
    if (!record) throw notFound('ICCIS project', code);

    const [day, month, year] = record.fechaInicio.split('/');
    return {
      title: record.nombre,
      description: `${record.resumen} (${record.lineaInvestigacion})`,
      startDate: `${year}-${month}-${day}`,
    };
  }
}
