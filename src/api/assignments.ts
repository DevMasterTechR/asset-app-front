import apiFetch from '@/lib/fetchClient'
import type { ActaStatus } from '@/api/devices'

const toOptionalPositiveNumber = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined
  const num = Number(value)
  if (!Number.isFinite(num) || num <= 0) return undefined
  return num
}

// Helper para manejar errores de la API (local, igual que en otros módulos)
const handleApiError = async (response: Response) => {
  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'Error desconocido' }));
    throw new Error(error.message || `Error ${response.status}`);
  }
  return response;
}
import type { Assignment } from '@/data/mockDataExtended'

export interface CreateAssignmentDto {
  assetId: string | number
  personId: string | number
  branchId?: string | number
  parentAssignmentId?: string | number
  assignmentDate?: string
  deliveryCondition: 'excellent' | 'good' | 'fair' | 'poor'
  deliveryNotes?: string
}

export interface UpdateAssignmentDto extends Partial<CreateAssignmentDto> {
  returnDate?: string
  returnCondition?: 'excellent' | 'good' | 'fair' | 'poor'
  returnNotes?: string
  actaStatus?: ActaStatus
  actaFirmadaAt?: string
  actaRecepcionStatus?: ActaStatus
  actaRecepcionFirmadaAt?: string
}

export interface PersonaCorta {
  id: number
  nombre: string
  codigo: string | null
  desde: string | null
}

export type FilaHistorialPersona = ReturnType<typeof mapBackendToFrontend> & {
  usoActual: {
    estado: 'propio' | 'compartido' | 'otra_persona' | 'disponible' | 'prestado' | 'mantenimiento' | 'ti' | 'baja'
    personas: PersonaCorta[]
    fecha?: string | null
    motivo?: string | null
  } | null
  siguiente: PersonaCorta | null
  lineas: {
    periodos: { numeros: string[]; operadoras: string[]; desde: string | null; hasta: string | null }[]
    // El registro de números empieza aquí: lo anterior no se sabe.
    registroDesde: string | null
    // Solo cuando no hay ningún registro del periodo: lo que tiene el equipo hoy.
    hoy: { numeros: string[]; operadoras: string[] } | null
  } | null
}

const mapBackendToFrontend = (b: any): Assignment & { asset?: any; person?: any; branch?: any; actaStatus?: string; actaFirmadaAt?: string; actaRecepcionStatus?: string; actaRecepcionFirmadaAt?: string } => {
  return {
    id: String(b.id),
    assetId: String(b.assetId),
    personId: String(b.personId),
    branchId: b.branchId ?? 0,
    assignmentDate: b.assignmentDate ? new Date(b.assignmentDate).toISOString() : new Date().toISOString(),
    returnDate: b.returnDate ? new Date(b.returnDate).toISOString() : undefined,
    deliveryCondition: b.deliveryCondition || 'good',
    returnCondition: b.returnCondition,
    deliveryNotes: b.deliveryNotes,
    returnNotes: b.returnNotes,
    actaStatus: b.actaStatus || 'no_generada',
    actaFirmadaAt: b.actaFirmadaAt || undefined,
    actaRecepcionStatus: b.actaRecepcionStatus || 'no_generada',
    actaRecepcionFirmadaAt: b.actaRecepcionFirmadaAt || undefined,
    // Incluir info relacionada si el backend la devuelve
    asset: b.asset ? {
      id: String(b.asset.id),
      assetCode: b.asset.assetCode,
      assetType: b.asset.assetType || b.asset.type,
      brand: b.asset.brand,
      model: b.asset.model,
      status: b.asset.status,
      assignedPersonId: b.asset.assignedPersonId,
      branchId: b.asset.branchId,
      serialNumber: b.asset.serialNumber,
      purchaseDate: b.asset.purchaseDate,
      attributesJson: b.asset.attributesJson || {},
    } : undefined,
    person: b.person ? {
      id: String(b.person.id),
      firstName: b.person.firstName,
      lastName: b.person.lastName,
    } : undefined,
    branch: b.branch
      ? {
          id: b.branch.id,
          name: b.branch.name,
        }
      : undefined,
  }
}

export const assignmentsApi = {
  async getAll(): Promise<Assignment[]> {
    const res = await apiFetch('/assignment-history', { method: 'GET' })
    await handleApiError(res)
    const data = await res.json()
    return data.map(mapBackendToFrontend)
  },

  // Historial de la pantalla Personas: cada fila trae además quién tiene hoy
  // el equipo, a quién pasó después y qué número(s) tenía en ese periodo.
  async getByPerson(personId: string | number): Promise<FilaHistorialPersona[]> {
    const res = await apiFetch(`/assignment-history/person/${personId}`, { method: 'GET' })
    await handleApiError(res)
    const data = await res.json()
    return data.map((b: any) => ({
      ...mapBackendToFrontend(b),
      usoActual: b.usoActual ?? null,
      siguiente: b.siguiente ?? null,
      lineas: b.lineas ?? null,
    }))
  },

  async getMyAssignments(): Promise<Assignment[]> {
    const res = await apiFetch('/assignment-history/user/my-assignments', { method: 'GET' })
    await handleApiError(res)
    const data = await res.json()
    return data.map(mapBackendToFrontend)
  },

  async create(payload: CreateAssignmentDto): Promise<{ assignment: Assignment; asset?: any }> {
    const normalizedBranchId = toOptionalPositiveNumber(payload.branchId)
    const normalizedParentAssignmentId = toOptionalPositiveNumber(payload.parentAssignmentId)
    const body = {
      assetId: Number(payload.assetId),
      personId: Number(payload.personId),
      branchId: normalizedBranchId,
      parentAssignmentId: normalizedParentAssignmentId,
      assignmentDate: payload.assignmentDate,
      deliveryCondition: payload.deliveryCondition,
      deliveryNotes: payload.deliveryNotes,
    }
    const res = await apiFetch('/assignment-history', { method: 'POST', body: JSON.stringify(body) })
    await handleApiError(res)
    const data = await res.json()
    // Si el backend devuelve { assignment, asset }
    if (data && data.assignment) {
      return { assignment: mapBackendToFrontend(data.assignment), asset: data.asset }
    }
    // Compatibilidad: si devuelve solo el assignment
    return { assignment: mapBackendToFrontend(data), asset: undefined }
  },

  async update(id: string, payload: UpdateAssignmentDto): Promise<Assignment> {
    const body: any = {}
    if (payload.assetId !== undefined) body.assetId = Number(payload.assetId)
    if (payload.personId !== undefined) body.personId = Number(payload.personId)
    const normalizedBranchId = toOptionalPositiveNumber(payload.branchId)
    if (normalizedBranchId !== undefined) body.branchId = normalizedBranchId
    if (payload.assignmentDate !== undefined) body.assignmentDate = payload.assignmentDate
    if (payload.deliveryCondition !== undefined) body.deliveryCondition = payload.deliveryCondition
    if (payload.deliveryNotes !== undefined) body.deliveryNotes = payload.deliveryNotes
    if (payload.returnDate !== undefined) body.returnDate = payload.returnDate
    if (payload.returnCondition !== undefined) body.returnCondition = payload.returnCondition
    if (payload.returnNotes !== undefined) body.returnNotes = payload.returnNotes
    if (payload.actaStatus !== undefined) body.actaStatus = payload.actaStatus
    if (payload.actaFirmadaAt !== undefined) body.actaFirmadaAt = payload.actaFirmadaAt
    if (payload.actaRecepcionStatus !== undefined) body.actaRecepcionStatus = payload.actaRecepcionStatus
    if (payload.actaRecepcionFirmadaAt !== undefined) body.actaRecepcionFirmadaAt = payload.actaRecepcionFirmadaAt

    const res = await apiFetch(`/assignment-history/${id}`, { method: 'PUT', body: JSON.stringify(body) })
    await handleApiError(res)
    const data = await res.json()
    // Si el backend devuelve { assignment, asset }
    if (data && data.assignment) {
      return mapBackendToFrontend(data.assignment)
    }
    return mapBackendToFrontend(data)
  },

  async updateActaStatus(id: string, actaStatus: ActaStatus, actaFirmadaAt?: string): Promise<Assignment> {
    const body: any = { actaStatus }
    if (actaFirmadaAt) body.actaFirmadaAt = actaFirmadaAt
    const res = await apiFetch(`/assignment-history/${id}`, { method: 'PUT', body: JSON.stringify(body) })
    await handleApiError(res)
    const data = await res.json()
    if (data && data.assignment) {
      return mapBackendToFrontend(data.assignment)
    }
    return mapBackendToFrontend(data)
  },

  async updateActaRecepcionStatus(id: string, actaRecepcionStatus: ActaStatus, actaRecepcionFirmadaAt?: string): Promise<Assignment> {
    const body: any = { actaRecepcionStatus }
    if (actaRecepcionFirmadaAt) body.actaRecepcionFirmadaAt = actaRecepcionFirmadaAt
    const res = await apiFetch(`/assignment-history/${id}`, { method: 'PUT', body: JSON.stringify(body) })
    await handleApiError(res)
    const data = await res.json()
    if (data && data.assignment) {
      return mapBackendToFrontend(data.assignment)
    }
    return mapBackendToFrontend(data)
  },

  async registerReturn(id: string, returnCondition: 'excellent' | 'good' | 'fair' | 'poor', returnNotes?: string): Promise<{ assignment: Assignment; asset?: any }> {
    const body = { returnDate: new Date().toISOString(), returnCondition, returnNotes }
    const res = await apiFetch(`/assignment-history/${id}`, { method: 'PUT', body: JSON.stringify(body) })
    await handleApiError(res)
    const data = await res.json()
    // Si el backend devuelve { assignment, asset }
    if (data && data.assignment) {
      return { assignment: mapBackendToFrontend(data.assignment), asset: data.asset }
    }
    // Compatibilidad: si devuelve solo el assignment
    return { assignment: mapBackendToFrontend(data), asset: undefined }
  },

  async delete(id: string): Promise<void> {
    const res = await apiFetch(`/assignment-history/${id}`, { method: 'DELETE' })
    await handleApiError(res)
  },
}
