import { useState, useEffect, useMemo } from 'react';
import React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import SearchableSelect from '@/components/ui/searchable-select';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { DateTimePicker } from '@/components/ui/DateTimePicker';
import { Device, CreateDeviceDto, DeviceStatus, devicesApi } from '@/api/devices';
import { peopleApi } from '@/api/people';
import { extractArray } from '@/lib/extractData';
import { assignmentsApi } from '@/api/assignments';
import { sortBranchesByName } from '@/lib/sort';
import { generateUniqueCodes } from '@/lib/generateUniqueCode';
import { calcularDepreciacion, formatoDinero } from '@/lib/depreciacion';
import { Loader2 } from 'lucide-react';

declare global {
  interface Window {
    __availableMice?: Array<any>;
    __availableTeclados?: Array<any>;
    __availableMonitores?: Array<any>;
    __availableStands?: Array<any>;
    __availableMemoryAdapters?: Array<any>;
    __availableNetworkAdapters?: Array<any>;
    __availableHubs?: Array<any>;
    __availableMousepads?: Array<any>;
    __availableBarcodeReaders?: Array<any>;
    __availableLaptopChargers?: Array<any>;
    __availableCellChargers?: Array<any>;
    __availableChargingCables?: Array<any>;
  }
}

/**
 * Accesorios que se pueden enlazar a un equipo.
 *
 * Ademas de los libres, se incluyen los que YA son de la misma persona: si
 * GISELLA ya tiene su cargador asignado, al abrir la ficha de su celular la
 * lista salia vacia y no habia forma de dejar constancia de que ese cargador
 * es el de ese celular. Un accesorio de otra persona NO aparece, que es lo
 * que evita volver a mezclar equipos entre companeros.
 */
async function reloadAvailableAccessories(personId?: number | string | null) {
  try {
    const res = await devicesApi.getAll(undefined, 1, 2000);
    const all = extractArray<any>(res) || [];
    const libreODeLaPersona = (d: any) =>
      (d.status === 'available' && !d.assignedPersonId) ||
      (personId != null && String(d.assignedPersonId) === String(personId));
    window.__availableMice = all.filter(d => d.assetType === 'mouse' && libreODeLaPersona(d));
    window.__availableTeclados = all.filter(d => d.assetType === 'teclado' && libreODeLaPersona(d));
    window.__availableMonitores = all.filter(d => d.assetType === 'monitor' && libreODeLaPersona(d));
    window.__availableStands = all.filter(d => d.assetType === 'soporte' && libreODeLaPersona(d));
    window.__availableMemoryAdapters = all.filter(d => d.assetType === 'adaptador-memoria' && libreODeLaPersona(d));
    window.__availableNetworkAdapters = all.filter(d => d.assetType === 'adaptador-red' && libreODeLaPersona(d));
    window.__availableHubs = all.filter(d => d.assetType === 'hub' && libreODeLaPersona(d));
    window.__availableMousepads = all.filter(d => d.assetType === 'mousepad' && libreODeLaPersona(d));
    window.__availableBarcodeReaders = all.filter(d => d.assetType === 'lector-codigos' && libreODeLaPersona(d));
    window.__availableLaptopChargers = all.filter(d => d.assetType === 'cargador-laptop' && libreODeLaPersona(d));
    window.__availableCellChargers = all.filter(d => d.assetType === 'cargador-celular' && libreODeLaPersona(d));
    window.__availableChargingCables = all.filter(d => d.assetType === 'cable-carga' && libreODeLaPersona(d));
  } catch (e) {
    console.error('Error cargando accesorios:', e);
  }
}

interface DeviceFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (data: CreateDeviceDto) => Promise<void>;
  device?: Device | null;
  mode: 'create' | 'edit';
  branches: Array<{ id: number; name: string }>;
  fixedType?: string;
}

const deviceTypes = [
  // Eliminamos 'seguridad' del listado visual
  { value: 'laptop', label: 'Laptop' },
  { value: 'desktop', label: 'PC/Sobremesa' },
  { value: 'celular', label: 'Celular' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'monitor', label: 'Monitor' },
  { value: 'mouse', label: 'Mouse' },
  { value: 'mousepad', label: 'Mousepad' },
  { value: 'soporte', label: 'Soporte' },
  { value: 'hub', label: 'HUB' },
  { value: 'usb', label: 'USB' },
  { value: 'adaptador-memoria', label: 'Adaptador Memoria' },
  { value: 'adaptador-red', label: 'Adaptador Red' },
  { value: 'teclado', label: 'Teclado' },
  { value: 'cargador-laptop', label: 'Cargador de Laptop' },
  { value: 'cargador-celular', label: 'Cargador de Celular' },
  { value: 'cable-carga', label: 'Cable de Cargador Cel' },
  { value: 'server', label: 'Servidor' },
  { value: 'printer', label: 'Impresora' },
  { value: 'ip-phone', label: 'Teléfono IP' },
  { value: 'lector-codigos', label: 'Lector de Códigos de Barras' },
];

// Operadoras moviles de Ecuador. Desde dic-2026 Movistar y Tuenti pasaron a
// ser TIGO: solo quedan estas tres. Lo que llegue escrito con el nombre viejo
// (un dato cargado antes, un chip que todavia anuncia "Movistar") se muestra
// ya como TIGO, y al guardar queda asi.
const OPERADORAS = ['TIGO', 'CLARO', 'CNT'] as const;
type Operadora = (typeof OPERADORAS)[number];

const normalizarOperadora = (valor: string): string => {
  const v = valor.trim().toUpperCase();
  if (!v) return '';
  if (/MOVISTAR|TUENTI|OTECEL|TIGO/.test(v)) return 'TIGO';
  if (v.includes('CLARO')) return 'CLARO';
  if (v.includes('CNT')) return 'CNT';
  return valor.trim();
};

const statusOptions: Array<{ value: DeviceStatus; label: string }> = [
  { value: 'available', label: 'Disponible' },
  { value: 'maintenance', label: 'Mantenimiento' },
  { value: 'decommissioned', label: 'Dado de baja' },
];

// Prefijos estandarizados para assetCode.
//
// SIN ESPACIOS alrededor del guion. Los llevaban ("CARG - "), y eso creaba
// codigos que NO coincidian con los que genera hwid-server ("CARG-007"): el
// mismo cargador terminaba dos veces en el inventario, uno asignado y otro
// suelto, y al intentar asignarlo saltaba un choque de codigo. Es tambien el
// origen de los "LAPT - 006" viejos que hay que normalizar al comparar en
// varios puntos del backend.
const CODE_PREFIXES: Record<string, string> = {
  laptop: 'LAPT-',
  celular: 'CEL-',
  mouse: 'MOSE-',
  mousepad: 'MPAD-',
  soporte: 'SPLP-',
  monitor: 'MONT-',
  teclado: 'TECLA-',
  // DESK y no PC: es el prefijo que usa HWIDApp (ver assetTypeFromPrefix en
  // hwid-server). Con dos prefijos distintos para el mismo tipo, la misma
  // computadora entraba como "PC-003" si se cargaba a mano y como "DESK-003"
  // si la registraba el programa -- dos filas para una sola maquina, y el
  // indice unico no lo atrapa porque son codigos legitimamente distintos.
  desktop: 'DESK-',
  tablet: 'TAB-',
  server: 'SERV-',
  printer: 'IMPR-',
  'adaptador-memoria': 'ADMM-',
  'adaptador-red': 'ARED-',
  hub: 'HUB-',
  usb: 'USB-',
  'ip-phone': 'TLIP-',
  'cargador-laptop': 'CARGL-',
  'cargador-celular': 'CARG-',
  'cable-carga': 'CARGC-',
  'lector-codigos': 'LECT-',
} as const;

export default function DeviceFormModal({
  open,
  onOpenChange,
  onSave,
  device,
  mode,
  branches,
  fixedType,
}: DeviceFormModalProps) {
  const [expandedImage, setExpandedImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [showAccessoryModal, setShowAccessoryModal] = useState(false);
  const [pendingNewAccessory, setPendingNewAccessory] = useState<string | null>(null);

  const [formData, setFormData] = useState<CreateDeviceDto>({
    assetCode: '',
    assetType: fixedType || 'laptop',
    brand: '',
    model: '',
    purchasePrice: undefined,
    serialNumber: '',
    status: 'available',
    branchId: undefined,
    assignedPersonId: undefined,
    purchaseDate: '',
    deliveryDate: '',
    receivedDate: '',
    notes: '',
    attributesJson: {},
  });

  const [pendingReceived, setPendingReceived] = useState(false);
  const [deliveryDateAuto, setDeliveryDateAuto] = useState<string>('');
  const [serverError, setServerError] = useState<string | null>(null);
  const [assignToPersonChecked, setAssignToPersonChecked] = useState(false);
  const [pendingAssignment, setPendingAssignment] = useState<{ deviceCode: string; deviceName: string; personName: string; deviceId: string; personId: string } | null>(null);

  // Se recarga tambien cuando cambia la persona del equipo: la lista incluye
  // los accesorios que ya son de ella, asi que si cambia el dueno la lista
  // deja de corresponder.
  useEffect(() => {
    if (open) reloadAvailableAccessories(formData.assignedPersonId ?? device?.assignedPersonId ?? null);
  }, [open, formData.assignedPersonId, device?.assignedPersonId]);

  useEffect(() => {
    const pending = getAttrValue('pendingNewAccessory');
    if (pending && typeof pending === 'string') {
      setPendingNewAccessory(pending);
      setShowAccessoryModal(true);
      handleAttributeChange('pendingNewAccessory', undefined);
    }
  }, [formData.attributesJson?.pendingNewAccessory]);

  useEffect(() => {
    if (device && mode === 'edit') {
      setFormData({
        assetCode: device.assetCode,
        assetType: device.assetType,
        brand: device.brand || '',
        model: device.model || '',
        purchasePrice: (device as any).purchasePrice ?? undefined,
        serialNumber: device.serialNumber || '',
        status: device.status || 'available',
        branchId: device.branchId,
        assignedPersonId: device.assignedPersonId,
        purchaseDate: device.purchaseDate?.substring(0, 16) || '',
        deliveryDate: device.deliveryDate?.substring(0, 16) || '',
        receivedDate: device.receivedDate?.substring(0, 16) || '',
        notes: device.notes || '',
        attributesJson: device.attributesJson || {},
      });

      (async () => {
        try {
          const all = await assignmentsApi.getAll();
          const related = all.filter(a => String(a.assetId) === String(device.id))
            .sort((a, b) => (a.assignmentDate > b.assignmentDate ? -1 : 1));
          const latest = related[0];
          if (latest && !latest.returnDate) {
            const d = new Date(latest.assignmentDate);
            const iso = isNaN(d.getTime())
              ? ''
              : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
            setDeliveryDateAuto(iso);
          } else {
            setDeliveryDateAuto('');
          }
        } catch (e) {
          setDeliveryDateAuto('');
        }
      })();
    } else if (mode === 'create') {
      setFormData({
        assetCode: '',
        assetType: fixedType || 'laptop',
        brand: '',
        model: '',
        purchasePrice: undefined,
        serialNumber: '',
        status: 'available',
        branchId: undefined,
        assignedPersonId: undefined,
        purchaseDate: '',
        deliveryDate: '',
        receivedDate: '',
        notes: '',
        attributesJson: {},
      });
      setDeliveryDateAuto('');
      setAssignToPersonChecked(false);
      setPendingAssignment(null);
    }
  }, [device, mode, open, fixedType]);

  // Prefijo automático al abrir el modal de agregar dispositivo, agrega los nuevos prefijos para Monitor y Teléfono IP
  useEffect(() => {
    if (mode !== 'create') return;
    const prefix = CODE_PREFIXES[formData.assetType as keyof typeof CODE_PREFIXES];
    setFormData(prev => {
      const current = prev.assetCode?.trim() || '';

      // Si ya tiene el prefijo correcto → no tocamos
      if (prefix && current.startsWith(prefix.trim())) {
        return prev;
      }

      // Si hay prefijo definido → lo ponemos
      if (prefix) {
        return {
          ...prev,
          assetCode: prefix,
        };
      }

      // Si no hay prefijo para este tipo → limpiamos
      return {
        ...prev,
        assetCode: '',
      };
    });
  }, [formData.assetType, mode, open]);

  const hasActiveAssignment = Boolean(device && (device.assignedPersonId || deliveryDateAuto));

  useEffect(() => {
    setPendingReceived(!formData.receivedDate);
  }, [formData.receivedDate]);

  const normalizeLocalToUTCISOString = (localDateTime?: string) => {
    if (!localDateTime || !localDateTime.trim()) return undefined;
    if (/[zZ]$/.test(localDateTime) || /[+-]\d{2}:\d{2}$/.test(localDateTime)) return localDateTime;

    const hasTime = localDateTime.includes('T');
    let year = 0;
    let month = 0;
    let day = 0;
    let hour = 0;
    let minute = 0;

    if (hasTime) {
      const [datePart, timePart] = localDateTime.split('T');
      [year, month, day] = datePart.split('-').map(Number);
      [hour, minute] = timePart.split(':').map(Number);
    } else {
      [year, month, day] = localDateTime.split('-').map(Number);
    }

    const localDate = new Date(year, month - 1, day, hour, minute);
    const utcMillis = localDate.getTime() - localDate.getTimezoneOffset() * 60000;
    return new Date(utcMillis).toISOString();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (mode === 'create' && (!quantity || quantity < 1)) {
      alert('La cantidad debe ser mayor a 0');
      return;
    }
    
    setLoading(true);
    setServerError(null);

    try {
      const phoneRaw = String(getAttrValue('phoneNumber') || '').trim();
      const phoneNormalized = phoneRaw.replace(/\s+/g, '').replace(/[^+0-9]/g, '');
      if ((formData.assetType === 'celular' || formData.assetType === 'tablet') && phoneNormalized) {
        // Se busca el equipo que ya tiene el número para decir CUÁL es
        // (código, tipo y a quién está asignado); antes solo decía "otro
        // dispositivo" y había que adivinar.
        const res = await devicesApi.getAll(undefined, 1, 10000);
        const allDevices = extractArray<any>(res) || [];
        const conflict = allDevices.find((d: any) => {
          const pn = d.attributesJson?.phoneNumber || d.attributesJson?.phone || '';
          const pnn = String(pn).trim().replace(/\s+/g, '').replace(/[^+0-9]/g, '');
          if (!pnn) return false;
          if (mode === 'edit' && String(d.id) === String(device?.id)) return false;
          return pnn === phoneNormalized;
        });
        if (conflict) {
          const persona = conflict.assignedPerson
            ? `${conflict.assignedPerson.firstName || ''} ${conflict.assignedPerson.lastName || ''}`.trim()
            : '';
          const equipo = [conflict.assetCode, conflict.brand, conflict.model].filter(Boolean).join(' ');
          const serie = conflict.serialNumber ? ` (serie ${conflict.serialNumber})` : '';
          const dueno = persona ? `, asignado a ${persona}` : ', sin persona asignada';
          setServerError(`El número ${phoneRaw} ya está en el dispositivo ${equipo || `#${conflict.id}`}${serie}${dueno}.`);
          setLoading(false);
          return;
        }
      }

      const iterations = mode === 'create' ? quantity : 1;
      
      // Obtener el prefijo del tipo de dispositivo
      const prefix = CODE_PREFIXES[formData.assetType as keyof typeof CODE_PREFIXES] || '';
      
      // Generar códigos únicos si hay prefijo y cantidad > 1
      let uniqueCodes: string[] = [];
      if (mode === 'create' && prefix && iterations > 1) {
        // Obtener códigos existentes para evitar duplicados
        const res = await devicesApi.getAll(undefined, 1, 5000);
        const existingDevices = extractArray<any>(res) || [];
        const existingCodes = new Set(existingDevices.map((d: any) => d.assetCode));
        uniqueCodes = generateUniqueCodes(prefix, iterations, existingCodes);
      }
      
      for (let i = 0; i < iterations; i++) {
        // Usar código único generado si existe, sino usar el del formulario
        const assetCode = uniqueCodes[i] || formData.assetCode;
        
        const cleanData: CreateDeviceDto = {
          assetCode: assetCode,
          assetType: formData.assetType,
          brand: formData.brand || undefined,
          model: formData.model === '' ? '' : (formData.model || undefined),
          purchasePrice: formData.purchasePrice,
          serialNumber: formData.serialNumber || undefined,
          status: formData.status || 'available',
          branchId: formData.branchId || undefined,
          assignedPersonId: formData.assignedPersonId || undefined,
          purchaseDate: normalizeLocalToUTCISOString(formData.purchaseDate),
          deliveryDate: normalizeLocalToUTCISOString(deliveryDateAuto || formData.deliveryDate),
          receivedDate: normalizeLocalToUTCISOString(formData.receivedDate),
          notes: formData.notes || undefined,
          attributesJson: Object.keys(formData.attributesJson || {}).length > 0 ? formData.attributesJson : undefined,
        };

        await onSave(cleanData);
      }

      // Si se debe asignar a una persona, mostrar alert después de guardar
      if (assignToPersonChecked && mode === 'create' && quantity === 1) {
        // Obtener el dispositivo recién creado para obtener su ID
        try {
          const res = await devicesApi.getAll(undefined, 1, 100);
          const devices = extractArray<any>(res) || [];
          const newDevice = devices.find((d: any) => d.assetCode === (uniqueCodes[0] || formData.assetCode));
          
          if (newDevice && formData.assignedPersonId) {
            // Obtener información de la persona
            const allPeopleRes = await peopleApi.getAll(undefined, 1, 5000).catch(() => []);
            const allPeople = extractArray<any>(allPeopleRes);
            const person = Array.isArray(allPeople) ? allPeople.find((p: any) => String(p.id) === String(formData.assignedPersonId)) : null;
            
            if (person) {
              const deviceName = `${formData.brand || ''} ${formData.model || ''}`.trim();
              const personName = `${person.firstName || ''} ${person.lastName || ''}`.trim();
              
              setPendingAssignment({
                deviceCode: uniqueCodes[0] || formData.assetCode,
                deviceName: deviceName || formData.assetType,
                personName: personName,
                deviceId: String(newDevice.id),
                personId: String(formData.assignedPersonId)
              });
              return; // No cerrar el modal, esperar a que el usuario responda el alert
            }
          }
        } catch (e) {
          console.error('Error preparing assignment:', e);
        }
      }

      onOpenChange(false);
    } catch (error: any) {
      console.error('Error al guardar:', error);
      const rawMessage = error?.response?.data?.message || error?.message || 'Error desconocido';
      const normalized = rawMessage.includes('asignación activa')
        ? 'No puedes editar este dispositivo hasta que deje de tener una asignación activa'
        : rawMessage;
      setServerError(normalized);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (field: keyof CreateDeviceDto, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleAttributeChange = (key: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      attributesJson: { ...(prev.attributesJson || {}), [key]: value },
    }));
  };

  // DOS LINEAS POR CELULAR
  // ======================
  // Un celular dual SIM lleva dos numeros, cada uno con su operadora. Los dos
  // van en los campos de siempre ("chipNumber" y "operator") separados por
  // " / ": es exactamente el formato que ya escribe hwid-server (ver
  // attributesParaCelular) y el que leen las actas de entrega. Inventar campos
  // nuevos habria obligado a tocar hwid, el backend y el acta, y ademas habria
  // dejado fuera los dos numeros que hwid ya tiene cargados.
  //
  // La operadora que falte se guarda como "—" para que las dos listas queden
  // alineadas: leyendo "0991111111 / 0992222222" contra "CLARO / —" se sabe
  // cual es de cual, cosa que se perderia si la lista de operadoras tuviera un
  // elemento menos.
  const lineasChip = (): { numero: string; operadora: string }[] => {
    const partir = (v: unknown) => String(v ?? '').split('/').map(x => x.trim());
    const numeros = partir(getAttrValue('chipNumber'));
    const operadoras = partir(getAttrValue('operator'));
    return [0, 1].map(i => ({
      numero: numeros[i] ?? '',
      operadora: operadoras[i] === '—' ? '' : normalizarOperadora(operadoras[i] ?? ''),
    }));
  };

  const setLineaChip = (indice: number, campo: 'numero' | 'operadora', valor: string) => {
    const lineas = lineasChip();
    lineas[indice] = { ...lineas[indice], [campo]: valor };
    // Manda el NUMERO: una operadora suelta sin numero no es una linea.
    const haySegunda = Boolean(lineas[1].numero.trim());
    const numeros = haySegunda ? `${lineas[0].numero} / ${lineas[1].numero}` : lineas[0].numero;
    const operadoras = haySegunda
      ? `${lineas[0].operadora || '—'} / ${lineas[1].operadora || '—'}`
      : lineas[0].operadora;
    handleAttributeChange('chipNumber', numeros);
    handleAttributeChange('phoneNumber', numeros);
    handleAttributeChange('operator', operadoras);
  };

  const getAttrValue = (key: string): any => formData.attributesJson?.[key];

  const branchOptions = useMemo(() => sortBranchesByName(branches).map(b => ({ label: b.name, value: b.id.toString() })), [branches]);

  const renderAccessoryBlock = (
    checkboxKey: string,
    labelText: string,
    radioKey: string,
    selectIdKey: string,
    assetType: string,
    availableList: any[]
  ) => {
    const hasAccessory = Boolean(getAttrValue(checkboxKey));

    return (
      <div className="space-y-4">
        <div className="flex items-center space-x-2">
          <Checkbox
            id={checkboxKey}
            checked={hasAccessory}
            onCheckedChange={(checked) => {
              handleAttributeChange(checkboxKey, checked === true);
              if (!checked) {
                handleAttributeChange(radioKey, undefined);
                handleAttributeChange(selectIdKey, undefined);
              }
            }}
          />
          <Label htmlFor={checkboxKey} className="cursor-pointer font-medium">
            {labelText}
          </Label>
        </div>

        {hasAccessory && (
          <>
            <div className="ml-8 flex flex-col gap-4">
              <label className="flex items-center space-x-2">
                <input
                  type="radio"
                  name={radioKey}
                  value="yes"
                  checked={getAttrValue(radioKey) === 'yes'}
                  onChange={() => {
                    handleAttributeChange(radioKey, 'yes');
                    handleAttributeChange(selectIdKey, undefined);
                    handleAttributeChange('pendingNewAccessory', assetType);
                  }}
                />
                <span>Agregar nuevo {labelText.toLowerCase().replace('¿tiene ', '').replace('?', '')}</span>
              </label>
              <label className="flex items-center space-x-2">
                <input
                  type="radio"
                  name={radioKey}
                  value="no"
                  checked={getAttrValue(radioKey) === 'no'}
                  onChange={() => {
                    handleAttributeChange(radioKey, 'no');
                    setShowAccessoryModal(false);
                  }}
                />
                <span>Asignar uno existente</span>
              </label>
            </div>

            {getAttrValue(radioKey) === 'no' && (
              <div className="ml-8 mt-3 w-full max-w-md">
                <Label>Selecciona uno disponible</Label>
                <SearchableSelect
                  value={getAttrValue(selectIdKey) ? String(getAttrValue(selectIdKey)) : ''}
                  onValueChange={(value) => handleAttributeChange(selectIdKey, value)}
                  placeholder="Buscar..."
                  options={availableList.map(item => ({
                    label: `${item.assetCode ?? item.id} - ${item.brand ?? ''} ${item.model ?? ''}`.trim(),
                    value: String(item.id),
                  }))}
                />
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const renderDynamicAttributes = () => {
    // Cargador de Laptop independiente
    if (formData.assetType === 'cargador-laptop') {
      return (
        <>
          <div className="space-y-2">
            <Label>Color</Label>
            <Input value={String(getAttrValue('color') || '')} onChange={e => handleAttributeChange('color', e.target.value)} placeholder="Negro, Blanco..." />
          </div>
          <div className="space-y-2">
            <Label>Potencia (W)</Label>
            <Input type="number" value={String(getAttrValue('wattage') || '')} onChange={e => handleAttributeChange('wattage', e.target.value)} placeholder="65" />
          </div>
          <div className="space-y-2">
            <Label>Tipo de conector</Label>
            <Input value={String(getAttrValue('connectorType') || '')} onChange={e => handleAttributeChange('connectorType', e.target.value)} placeholder="USB-C, Barrel..." />
          </div>
        </>
      );
    }
    // Cargador de Celular independiente
    if (formData.assetType === 'cargador-celular') {
      return (
        <>
          <div className="space-y-2">
            <Label>Color</Label>
            <Input value={String(getAttrValue('color') || '')} onChange={e => handleAttributeChange('color', e.target.value)} placeholder="Negro, Blanco..." />
          </div>
          <div className="space-y-2">
            <Label>Potencia (W)</Label>
            <Input type="number" value={String(getAttrValue('wattage') || '')} onChange={e => handleAttributeChange('wattage', e.target.value)} placeholder="20" />
          </div>
          <div className="space-y-2">
            <Label>Tipo de conector</Label>
            <Input value={String(getAttrValue('connectorType') || '')} onChange={e => handleAttributeChange('connectorType', e.target.value)} placeholder="USB-C, USB-A..." />
          </div>
        </>
      );
    }
    // Cable de cargador cel independiente
    if (formData.assetType === 'cable-carga') {
      return (
        <>
          <div className="space-y-2">
            <Label>Color</Label>
            <Input value={String(getAttrValue('color') || '')} onChange={e => handleAttributeChange('color', e.target.value)} placeholder="Negro, Blanco..." />
          </div>
          <div className="space-y-2">
            <Label>Longitud (cm)</Label>
            <Input type="number" value={String(getAttrValue('length') || '')} onChange={e => handleAttributeChange('length', e.target.value)} placeholder="100" />
          </div>
          <div className="space-y-2">
            <Label>Tipo de conector</Label>
            <Input value={String(getAttrValue('connectorType') || '')} onChange={e => handleAttributeChange('connectorType', e.target.value)} placeholder="USB-C, Lightning..." />
          </div>
        </>
      );
    }
    switch (formData.assetType) {
      case 'seguridad':
        return (
          <>
            <div className="space-y-2">
              <Label>Categoría</Label>
              <Input value={String(getAttrValue('categoria') || '')} onChange={e => handleAttributeChange('categoria', e.target.value)} placeholder="Ej: Cámara, Sensor, Alarma..." />
            </div>
            <div className="space-y-2">
              <Label>Cantidad</Label>
              <Input type="number" value={String(getAttrValue('cantidad') || '')} onChange={e => handleAttributeChange('cantidad', e.target.value)} placeholder="1" />
            </div>
            <div className="space-y-2">
              <Label>Ubicación</Label>
              <Input value={String(getAttrValue('ubicacion') || '')} onChange={e => handleAttributeChange('ubicacion', e.target.value)} placeholder="Ej: Oficina, Bodega, Entrada..." />
            </div>
            <div className="space-y-2">
              <Label>Estado</Label>
              <Input value={String(getAttrValue('estado') || '')} onChange={e => handleAttributeChange('estado', e.target.value)} placeholder="Operativo, Dañado, En revisión..." />
            </div>
            <div className="space-y-2">
              <Label>Sucursal</Label>
              <Input value={String(getAttrValue('sucursal') || '')} onChange={e => handleAttributeChange('sucursal', e.target.value)} placeholder="Nombre de la sucursal" />
            </div>
            <div className="space-y-2">
              <Label>Imagen (link)</Label>
              <Input value={String(getAttrValue('imagen') || '')} onChange={e => handleAttributeChange('imagen', e.target.value)} placeholder="https://..." />
              {getAttrValue('imagen') && getAttrValue('imagen').match(/^https?:\/\/.+\.(jpg|jpeg|png|gif|webp)$/i) && (
                <div className="mt-2">
                  <img
                    src={getAttrValue('imagen')}
                    alt="Vista previa"
                    style={{ maxWidth: '180px', maxHeight: '120px', borderRadius: '8px', border: '1px solid #ddd', cursor: 'pointer' }}
                    onClick={() => setExpandedImage(getAttrValue('imagen'))}
                  />
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label>Observación</Label>
              <Textarea value={String(getAttrValue('observacion') || '')} onChange={e => handleAttributeChange('observacion', e.target.value)} placeholder="Observaciones adicionales..." rows={2} />
            </div>
          </>
        );
      case 'laptop':
      case 'desktop':
      case 'server':
        return (
          <>
            <div className="space-y-2">
              <Label>CPU/Procesador</Label>
              <Input value={String(getAttrValue('cpu') || '')} onChange={e => handleAttributeChange('cpu', e.target.value)} placeholder="Intel Core i5-1135G7" />
            </div>
            <div className="space-y-2">
              <Label>RAM (GB)</Label>
              <Input type="number" value={Number(getAttrValue('ram')) || ''} onChange={e => handleAttributeChange('ram', e.target.value ? Number(e.target.value) : 0)} placeholder="16" />
            </div>
            <div className="space-y-2">
              <Label>Tipo de RAM</Label>
              <SearchableSelect
                value={String(getAttrValue('ramType') || 'none')}
                onValueChange={value => handleAttributeChange('ramType', value === 'none' ? '' : value)}
                placeholder="Selecciona tipo"
                options={[
                  { label: 'No especificado', value: 'none' },
                  { label: 'DDR3', value: 'DDR3' },
                  { label: 'LPDDR4', value: 'LPDDR4' },
                  { label: 'DDR4', value: 'DDR4' },
                  { label: 'LPDDR5', value: 'LPDDR5' },
                  { label: 'DDR5', value: 'DDR5' },
                ]}
              />
            </div>
            <div className="space-y-2">
              <Label>RAM (MHz)</Label>
              <Input
                type="number"
                value={Number(getAttrValue('ramMhz')) || ''}
                onChange={e => handleAttributeChange('ramMhz', e.target.value ? Number(e.target.value) : 0)}
                placeholder="3200"
              />
            </div>
            <div className="space-y-2">
              <Label>Almacenamiento</Label>
              <Input value={String(getAttrValue('storage') || '')} onChange={e => handleAttributeChange('storage', e.target.value)} placeholder="512GB SSD" />
            </div>
            {/* ...eliminar el checkbox de cargador al inicio... */}
            <div className="flex items-center space-x-2">
              <Checkbox id="hasBag" checked={Boolean(getAttrValue('hasBag'))} onCheckedChange={c => handleAttributeChange('hasBag', c === true)} />
              <Label htmlFor="hasBag">¿Tiene maletín/bolso?</Label>
            </div>

            {renderAccessoryBlock('hasMouse', '¿Tiene mouse?', 'hasMouseRadio', 'selectedMouseId', 'mouse', window.__availableMice ?? [])}
            {renderAccessoryBlock('hasTeclado', '¿Tiene teclado?', 'hasTecladoRadio', 'selectedTecladoId', 'teclado', window.__availableTeclados ?? [])}
            {renderAccessoryBlock('hasMonitor', '¿Tiene monitor?', 'hasMonitorRadio', 'selectedMonitorId', 'monitor', window.__availableMonitores ?? [])}
            {renderAccessoryBlock('hasStand', '¿Tiene soporte?', 'hasStandRadio', 'selectedStandId', 'soporte', window.__availableStands ?? [])}
            {renderAccessoryBlock('hasMemoryAdapter', '¿Tiene adaptador de memoria?', 'hasMemoryAdapterRadio', 'selectedMemoryAdapterId', 'adaptador-memoria', window.__availableMemoryAdapters ?? [])}
            {renderAccessoryBlock('hasNetworkAdapter', '¿Tiene adaptador de red?', 'hasNetworkAdapterRadio', 'selectedNetworkAdapterId', 'adaptador-red', window.__availableNetworkAdapters ?? [])}
            {renderAccessoryBlock('hasHub', '¿Tiene HUB?', 'hasHubRadio', 'selectedHubId', 'hub', window.__availableHubs ?? [])}
            {renderAccessoryBlock('hasMousepad', '¿Tiene mousepad?', 'hasMousepadRadio', 'selectedMousepadId', 'mousepad', window.__availableMousepads ?? [])}
            {renderAccessoryBlock('hasBarcodeReader', '¿Tiene lector de códigos (pistola)?', 'hasBarcodeReaderRadio', 'selectedBarcodeReaderId', 'lector-codigos', window.__availableBarcodeReaders ?? [])}
            {renderAccessoryBlock('hasLaptopCharger', '¿Tiene cargador?', 'hasLaptopChargerRadio', 'selectedLaptopChargerId', 'cargador-laptop', window.__availableLaptopChargers ?? [])}
          </>
        );

      case 'celular':
      case 'tablet': {
        // IMEIs dinámicos
        const imeis: string[] = Array.isArray(getAttrValue('imeis')) ? getAttrValue('imeis') : (getAttrValue('imeis') ? [getAttrValue('imeis')] : ['']);
        const handleImeiChange = (idx: number, value: string) => {
          const newImeis = [...imeis];
          newImeis[idx] = value;
          handleAttributeChange('imeis', newImeis.filter(i => i.trim() !== ''));
        };
        const addImei = () => {
          handleAttributeChange('imeis', [...imeis, '']);
        };
        const removeImei = (idx: number) => {
          const newImeis = imeis.filter((_, i) => i !== idx);
          handleAttributeChange('imeis', newImeis);
        };
        return (
          <>
            <div className="space-y-2">
              <Label>IMEI</Label>
              {imeis.map((imei, idx) => (
                <div key={idx} className="flex items-center gap-2 mb-2">
                  <Input
                    value={imei}
                    onChange={e => handleImeiChange(idx, e.target.value)}
                    placeholder={`IMEI ${idx + 1}`}
                  />
                  {imeis.length > 1 && (
                    <Button type="button" variant="destructive" size="icon" onClick={() => removeImei(idx)} title="Eliminar IMEI">
                      –
                    </Button>
                  )}
                  {idx === imeis.length - 1 && (
                    <Button type="button" variant="outline" size="icon" onClick={addImei} title="Agregar IMEI">
                      +
                    </Button>
                  )}
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <Label>Procesador</Label>
              <Input value={String(getAttrValue('cpu') || '')} onChange={e => handleAttributeChange('cpu', e.target.value)} placeholder="A14 Bionic" />
            </div>
            <div className="space-y-2">
              <Label>RAM (GB)</Label>
              <Input type="number" value={Number(getAttrValue('ram')) || ''} onChange={e => handleAttributeChange('ram', e.target.value ? Number(e.target.value) : 0)} placeholder="4" />
            </div>
            <div className="space-y-2">
              <Label>Color</Label>
              <Input value={String(getAttrValue('color') || '')} onChange={e => handleAttributeChange('color', e.target.value)} placeholder="Rojo , Negro , Azul , etc" />
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox id="hasMicas" checked={Boolean(getAttrValue('hasMicas'))} onCheckedChange={c => handleAttributeChange('hasMicas', c === true)} />
              <Label htmlFor="hasMicas">¿Tiene mica?</Label>
            </div>
            {renderAccessoryBlock('hasCellCharger', '¿Tiene cargador cel?', 'hasCellChargerRadio', 'selectedCellChargerId', 'cargador-celular', window.__availableCellChargers ?? [])}
            {renderAccessoryBlock('hasChargingCable', '¿Tiene cable de cargador cel?', 'hasChargingCableRadio', 'selectedChargingCableId', 'cable-carga', window.__availableChargingCables ?? [])}
            <div className="space-y-2">
              <div className="flex items-center space-x-2">
                <Checkbox id="hasChip" checked={Boolean(getAttrValue('hasChip'))} onCheckedChange={c => handleAttributeChange('hasChip', c === true)} />
                <Label htmlFor="hasChip">¿Tiene chip?</Label>
              </div>
              {getAttrValue('hasChip') && (
                <div className="ml-8 space-y-4">
                  {[0, 1].map(i => {
                    const linea = lineasChip()[i];
                    return (
                      <div key={i} className="space-y-2">
                        <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                          {i === 0 ? 'Primera línea' : 'Segunda línea (opcional)'}
                        </Label>
                        <select
                          className="w-full border rounded px-2 py-1"
                          aria-label={i === 0 ? 'Operadora de la primera línea' : 'Operadora de la segunda línea'}
                          value={linea.operadora}
                          onChange={e => setLineaChip(i, 'operadora', e.target.value)}
                        >
                          <option value="">Operadora</option>
                          {OPERADORAS.map(op => (
                            <option key={op} value={op}>{op}</option>
                          ))}
                          {/* Un valor viejo que no es ninguna de las tres se
                              muestra tal cual para no borrarlo en silencio. */}
                          {linea.operadora && !OPERADORAS.includes(linea.operadora as Operadora) && (
                            <option value={linea.operadora}>{linea.operadora}</option>
                          )}
                        </select>
                        <Input
                          value={linea.numero}
                          onChange={e => setLineaChip(i, 'numero', e.target.value)}
                          placeholder={i === 0 ? 'Número del chip' : 'Número del segundo chip'}
                        />
                      </div>
                    );
                  })}
                  <p className="text-xs text-muted-foreground">
                    Si el celular tiene dos chips, llena también la segunda línea: las dos
                    salen en el acta de entrega.
                  </p>
                </div>
              )}
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox id="hasCase" checked={Boolean(getAttrValue('hasCase'))} onCheckedChange={c => handleAttributeChange('hasCase', c === true)} />
              <Label htmlFor="hasCase">¿Tiene estuche?</Label>
            </div>
          </>
        );
      }

      case 'ip-phone':
        return (
          <>
            <div className="space-y-2">
              <Label>Extensión</Label>
              <Input value={String(getAttrValue('extension') || '')} onChange={e => handleAttributeChange('extension', e.target.value)} placeholder="101" />
            </div>
            <div className="space-y-2">
              <Label>Número</Label>
              <Input value={String(getAttrValue('phoneNumber') || '')} onChange={e => handleAttributeChange('phoneNumber', e.target.value)} placeholder="+593..." />
            </div>
          </>
        );

      case 'printer':
        return (
          <>
            <div className="space-y-2">
              <Label>Tipo de impresora</Label>
              <SearchableSelect
                value={String(getAttrValue('printerType') || 'none')}
                onValueChange={value => handleAttributeChange('printerType', value === 'none' ? '' : value)}
                placeholder="Selecciona tipo"
                options={[
                  { label: 'Ninguno', value: 'none' },
                  { label: 'Láser', value: 'laser' },
                  { label: 'Inyección de tinta', value: 'inkjet' },
                  { label: 'Matricial', value: 'dot-matrix' },
                  { label: 'Térmica', value: 'thermal' },
                ]}
              />
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox id="isColor" checked={Boolean(getAttrValue('isColor'))} onCheckedChange={c => handleAttributeChange('isColor', c === true)} />
              <Label htmlFor="isColor">¿Imprime en color?</Label>
            </div>
            <div className="space-y-2">
              <Label>Conectividad</Label>
              <SearchableSelect
                value={String(getAttrValue('connectivity') || 'none')}
                onValueChange={value => handleAttributeChange('connectivity', value === 'none' ? '' : value)}
                placeholder="Selecciona conectividad"
                options={[
                  { label: 'Ninguno', value: 'none' },
                  { label: 'USB', value: 'usb' },
                  { label: 'WiFi', value: 'wifi' },
                  { label: 'Ethernet', value: 'ethernet' },
                  { label: 'Bluetooth', value: 'bluetooth' },
                ]}
              />
            </div>
            <div className="space-y-2">
              <Label>Velocidad de impresión (ppm)</Label>
              <Input type="number" value={Number(getAttrValue('printSpeed')) || ''} onChange={e => handleAttributeChange('printSpeed', e.target.value ? Number(e.target.value) : 0)} placeholder="20" />
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox id="hasScanner" checked={Boolean(getAttrValue('hasScanner'))} onCheckedChange={c => handleAttributeChange('hasScanner', c === true)} />
              <Label htmlFor="hasScanner">¿Tiene escáner?</Label>
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox id="hasFax" checked={Boolean(getAttrValue('hasFax'))} onCheckedChange={c => handleAttributeChange('hasFax', c === true)} />
              <Label htmlFor="hasFax">¿Tiene fax?</Label>
            </div>
          </>
        );

      case 'monitor':
        return (
          <>
            <div className="space-y-2">
              <Label>Tamaño (pulgadas)</Label>
              <Input type="number" value={Number(getAttrValue('screenSize')) || ''} onChange={e => handleAttributeChange('screenSize', e.target.value ? Number(e.target.value) : 0)} placeholder="24" />
            </div>
            <div className="space-y-2">
              <Label>Resolución (px)</Label>
              <Input value={String(getAttrValue('resolution') || '')} onChange={e => handleAttributeChange('resolution', e.target.value)} placeholder="1920x1080" />
            </div>
            <div className="space-y-2">
              <Label>Tipo de panel</Label>
              <Input value={String(getAttrValue('panelType') || '')} onChange={e => handleAttributeChange('panelType', e.target.value)} placeholder="IPS, TN, VA..." />
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox id="hasHDMI" checked={Boolean(getAttrValue('hasHDMI'))} onCheckedChange={c => handleAttributeChange('hasHDMI', c === true)} />
              <Label htmlFor="hasHDMI">¿Tiene HDMI?</Label>
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox id="hasVGA" checked={Boolean(getAttrValue('hasVGA'))} onCheckedChange={c => handleAttributeChange('hasVGA', c === true)} />
              <Label htmlFor="hasVGA">¿Tiene VGA?</Label>
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox id="hasPowerCable" checked={Boolean(getAttrValue('hasPowerCable'))} onCheckedChange={c => handleAttributeChange('hasPowerCable', c === true)} />
              <Label htmlFor="hasPowerCable">¿Tiene cable de poder?</Label>
            </div>
          </>
        );

      case 'teclado':
        return (
          <>
            <div className="space-y-2">
              <Label>Tipo de conexión</Label>
              <SearchableSelect
                value={String(getAttrValue('connectionType') || 'none')}
                onValueChange={value => handleAttributeChange('connectionType', value === 'none' ? '' : value)}
                placeholder="Selecciona tipo"
                options={[
                  { label: 'Ninguno', value: 'none' },
                  { label: 'USB', value: 'USB' },
                  { label: 'Bluetooth', value: 'Bluetooth' },
                  { label: 'Inalámbrico (2.4GHz)', value: 'Wireless' },
                  { label: 'Cable', value: 'Wired' },
                ]}
              />
            </div>
            <div className="space-y-2">
              <Label>Color</Label>
              <Input value={String(getAttrValue('color') || '')} onChange={e => handleAttributeChange('color', e.target.value)} placeholder="Negro, Blanco..." />
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox id="hasBatteries" checked={Boolean(getAttrValue('hasBatteries'))} onCheckedChange={c => handleAttributeChange('hasBatteries', c === true)} />
              <Label htmlFor="hasBatteries">¿Requiere baterías?</Label>
            </div>
          </>
        );

      case 'mouse':
        return (
          <>
            <div className="space-y-2">
              <Label>Color</Label>
              <Input value={String(getAttrValue('color') || '')} onChange={e => handleAttributeChange('color', e.target.value)} placeholder="Negro, Blanco, Azul..." />
            </div>
            <div className="flex items-center space-x-2 mt-2">
              <Checkbox id="isWireless" checked={Boolean(getAttrValue('isWireless'))} onCheckedChange={c => handleAttributeChange('isWireless', c === true)} />
              <Label htmlFor="isWireless">¿Es inalámbrico?</Label>
            </div>
            {getAttrValue('isWireless') === true && (
              <>
                <div className="space-y-2 mt-2">
                  <Label>Tipo de batería</Label>
                  <select className="w-full border rounded px-2 py-1" value={String(getAttrValue('batteryType') || '')} onChange={e => handleAttributeChange('batteryType', e.target.value)}>
                    <option value="">Seleccione</option>
                    <option value="interna">Interna</option>
                    <option value="externa">Externa</option>
                  </select>
                </div>
                {getAttrValue('batteryType') === 'interna' && (
                  <div className="flex items-center space-x-2 mt-2">
                    <Checkbox id="hasChargeCable" checked={Boolean(getAttrValue('hasChargeCable'))} onCheckedChange={c => handleAttributeChange('hasChargeCable', c === true)} />
                    <Label htmlFor="hasChargeCable">¿Se entrega con cable de carga?</Label>
                  </div>
                )}
                {getAttrValue('batteryType') === 'externa' && (
                  <div className="flex items-center space-x-2 mt-2">
                    <Checkbox id="hasBatteryIncluded" checked={Boolean(getAttrValue('hasBatteryIncluded'))} onCheckedChange={c => handleAttributeChange('hasBatteryIncluded', c === true)} />
                    <Label htmlFor="hasBatteryIncluded">¿Se entrega con batería?</Label>
                  </div>
                )}
              </>
            )}
          </>
        );

      case 'mousepad':
        return (
          <>
            <div className="space-y-2">
              <Label>Color</Label>
              <Input
                value={String(getAttrValue('color') || '')}
                onChange={e => handleAttributeChange('color', e.target.value)}
                placeholder="Negro, RGB, Gris, etc."
              />
            </div>
          </>
        );

      // Lector de códigos de barras (la "pistola"). Marca, modelo y serie
      // van en los campos generales; aquí lo propio del lector. Son los mismos
      // datos que pide HWIDApp, para que lleguen iguales por los dos lados.
      case 'lector-codigos':
        return (
          <>
            <div className="space-y-2">
              <Label>Tipo de conexión</Label>
              <Input
                value={String(getAttrValue('connectionType') || '')}
                onChange={e => handleAttributeChange('connectionType', e.target.value)}
                placeholder="USB, Inalámbrico, Bluetooth"
              />
            </div>
            <div className="space-y-2">
              <Label>Color</Label>
              <Input
                value={String(getAttrValue('color') || '')}
                onChange={e => handleAttributeChange('color', e.target.value)}
                placeholder="Negro, Gris, etc."
              />
            </div>
          </>
        );

      case 'soporte':
        return (
          <>
            <div className="space-y-2">
              <Label>Color</Label>
              <Input value={String(getAttrValue('color') || '')} onChange={e => handleAttributeChange('color', e.target.value)} placeholder="Negro, Gris, etc." />
            </div>
            <div className="space-y-2">
              <Label>Material</Label>
              <Input value={String(getAttrValue('material') || '')} onChange={e => handleAttributeChange('material', e.target.value)} placeholder="Metal, Plástico, etc." />
            </div>
          </>
        );

      case 'adaptador-memoria':
        return (
          <>
            <div className="space-y-2">
              <Label>Color</Label>
              <Input value={String(getAttrValue('color') || '')} onChange={e => handleAttributeChange('color', e.target.value)} placeholder="Negro, Blanco..." />
            </div>
            <div className="space-y-2">
              <Label>Tipo de conexión</Label>
              <SearchableSelect
                value={String(getAttrValue('connectionType') || 'none')}
                onValueChange={value => handleAttributeChange('connectionType', value === 'none' ? '' : value)}
                placeholder="Selecciona tipo"
                options={[
                  { label: 'Ninguno', value: 'none' },
                  { label: 'USB-A', value: 'USB-A' },
                  { label: 'USB-C', value: 'USB-C' },
                ]}
              />
            </div>
          </>
        );

      case 'adaptador-red':
        return (
          <>
            <div className="space-y-2">
              <Label>Color</Label>
              <Input value={String(getAttrValue('color') || '')} onChange={e => handleAttributeChange('color', e.target.value)} placeholder="Negro, Blanco..." />
            </div>
            <div className="space-y-2">
              <Label>Tipo de conexión</Label>
              <SearchableSelect
                value={String(getAttrValue('connectionType') || 'none')}
                onValueChange={value => handleAttributeChange('connectionType', value === 'none' ? '' : value)}
                placeholder="Selecciona tipo"
                options={[
                  { label: 'Ninguno', value: 'none' },
                  { label: 'USB-A', value: 'USB-A' },
                  { label: 'USB-C', value: 'USB-C' },
                  { label: 'RJ45', value: 'RJ45' },
                ]}
              />
            </div>
          </>
        );

      case 'hub':
        return (
          <>
            <div className="space-y-2">
              <Label>Modelo</Label>
              <Input value={String(getAttrValue('model') || '')} onChange={e => handleAttributeChange('model', e.target.value)} placeholder="Ej: UH400" />
            </div>
            <div className="space-y-2">
              <Label>Tipo de conexión</Label>
              <SearchableSelect
                value={String(getAttrValue('connectionType') || 'none')}
                onValueChange={value => handleAttributeChange('connectionType', value === 'none' ? '' : value)}
                placeholder="Selecciona tipo"
                options={[
                  { label: 'Ninguno', value: 'none' },
                  { label: 'USB-A', value: 'USB-A' },
                  { label: 'USB-C', value: 'USB-C' },
                ]}
              />
            </div>
            <div className="space-y-2">
              <Label>Número de puertos</Label>
              <Input type="number" value={Number(getAttrValue('portCount')) || ''} onChange={e => handleAttributeChange('portCount', e.target.value ? Number(e.target.value) : 0)} placeholder="4" />
            </div>
          </>
        );

      case 'usb':
        return (
          <>
            <div className="space-y-2">
              <Label>Tipo de entrada</Label>
              <SearchableSelect
                value={String(getAttrValue('connectionType') || 'none')}
                onValueChange={value => handleAttributeChange('connectionType', value === 'none' ? '' : value)}
                placeholder="Selecciona tipo"
                options={[
                  { label: 'Ninguno', value: 'none' },
                  { label: 'USB-A', value: 'USB-A' },
                  { label: 'USB-C', value: 'USB-C' },
                  { label: 'USB 3.0', value: 'USB 3.0' },
                  { label: 'USB 2.0', value: 'USB 2.0' },
                ]}
              />
            </div>
            <div className="space-y-2">
              <Label>Capacidad (GB)</Label>
              <Input type="number" value={Number(getAttrValue('capacityGB')) || ''} onChange={e => handleAttributeChange('capacityGB', e.target.value ? Number(e.target.value) : 0)} placeholder="32" />
            </div>
          </>
        );

      default:
        return null;
    }
  };

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{mode === 'create' ? 'Agregar dispositivo' : 'Editar dispositivo'}</DialogTitle>
          <DialogDescription>
            {mode === 'create' ? 'Completa los datos del nuevo dispositivo.' : 'Modifica los datos del dispositivo.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Código <span className="text-destructive">*</span></Label>
              <Input
                value={formData.assetCode}
                onChange={e => handleChange('assetCode', e.target.value)}
                placeholder="Ej: LAPT - 042"
                required
              />
              {mode === 'create' && formData.assetType in CODE_PREFIXES && (
                <p className="text-xs text-muted-foreground mt-1">
                  Prefijo automático: <strong>{CODE_PREFIXES[formData.assetType as keyof typeof CODE_PREFIXES]}</strong>
                  (agrega el número o identificador después)
                </p>
              )}
            </div>

            {fixedType ? (
              <div className="space-y-2">
                <Label>Tipo</Label>
                <Input value={fixedType.charAt(0).toUpperCase() + fixedType.slice(1)} disabled className="bg-muted" />
              </div>
            ) : (
              <div className="space-y-2">
                <Label>Tipo <span className="text-destructive">*</span></Label>
                <SearchableSelect
                  value={formData.assetType}
                  onValueChange={value => handleChange('assetType', value)}
                  placeholder="Selecciona tipo"
                  options={deviceTypes.map(t => ({ label: t.label, value: t.value }))}
                />
              </div>
            )}

            <div className="space-y-2">
              <Label>Marca</Label>
              <Input value={formData.brand} onChange={e => handleChange('brand', e.target.value)} placeholder="Dell, HP..." />
            </div>
            <div className="space-y-2">
              <Label>Modelo</Label>
              <Input value={formData.model} onChange={e => handleChange('model', e.target.value)} placeholder="Latitude 5420" />
            </div>
            <div className="space-y-2">
              <Label>Número de serie</Label>
              <Input value={formData.serialNumber} onChange={e => handleChange('serialNumber', e.target.value)} placeholder="SN123456" />
            </div>
            <div className="space-y-2">
              <Label>Estado <span className="text-destructive">*</span></Label>
              <SearchableSelect
                value={formData.status || ''}
                onValueChange={value => handleChange('status', value as DeviceStatus)}
                placeholder="Selecciona estado"
                options={statusOptions.map(s => ({ label: s.label, value: s.value }))}
                disabled={hasActiveAssignment}
              />
              {hasActiveAssignment && (
                <div className="text-sm text-rose-600 mt-1">
                  No puedes editar este dispositivo hasta que deje de tener una asignación activa.
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label>Sucursal</Label>
              <SearchableSelect
                value={formData.branchId?.toString() || ''}
                onValueChange={value => handleChange('branchId', value === '' ? undefined : Number(value))}
                placeholder="Sin sucursal"
                options={branchOptions}
              />
            </div>
          </div>

          {renderDynamicAttributes() && (
            <div className="border-t pt-4">
              <h3 className="text-sm font-semibold mb-3">Atributos específicos</h3>
              <div className="space-y-6">{renderDynamicAttributes()}</div>
            </div>
          )}

          <div className="border-t pt-4">
            <h3 className="text-sm font-semibold mb-3">Fechas</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Fecha de compra</Label>
                <DateTimePicker value={formData.purchaseDate} onChange={value => handleChange('purchaseDate', value)} />
              </div>
              <div className="space-y-2">
                <Label>Precio de compra</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={formData.purchasePrice ?? ''}
                  onChange={e => handleChange('purchasePrice', e.target.value === '' ? undefined : Number(e.target.value))}
                  placeholder="0.00"
                />
                {(() => {
                  // Valor actual con la misma regla del acta (20% anual por mes; mínimo
                  // $50 solo en laptops y celulares).
                  const dep = calcularDepreciacion(formData.purchasePrice, formData.purchaseDate, formData.assetType);
                  if (!dep) {
                    return (
                      <p className="text-xs text-muted-foreground">
                        {formData.purchasePrice != null && !formData.purchaseDate
                          ? 'Pon la fecha de compra para calcular el valor actual.'
                          : 'Si vino incluido con otro equipo (p. ej. el cargador del celular), déjalo vacío.'}
                      </p>
                    );
                  }
                  return (
                    <p className="text-xs text-muted-foreground">
                      Valor actual: <span className="font-semibold text-foreground">{formatoDinero(dep.valorActual)}</span>
                      {' '}· depreciación {Math.round(dep.porcentaje * 100) / 100}%
                      {dep.enValorMinimo ? ' (valor mínimo)' : ''}
                    </p>
                  );
                })()}
              </div>
              <div className="space-y-2">
                <Label>Fecha de entrega</Label>
                <div className="text-sm text-muted-foreground">
                  {deliveryDateAuto ? deliveryDateAuto.replace('T', ' ') : 'Sin fecha'}
                </div>
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label>Fecha de recepción</Label>
                <div className="flex items-center gap-3 mt-2">
                  <div className="flex-1">
                    <DateTimePicker value={formData.receivedDate} onChange={value => handleChange('receivedDate', value)} />
                  </div>
                  <div className="flex items-center space-x-2">
                    <input
                      type="checkbox"
                      checked={pendingReceived}
                      onChange={e => {
                        setPendingReceived(e.target.checked);
                        if (e.target.checked) handleChange('receivedDate', '');
                      }}
                      disabled={hasActiveAssignment}
                    />
                    <Label className="cursor-pointer">Recepción pendiente</Label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Notas</Label>
            <Textarea value={formData.notes} onChange={e => handleChange('notes', e.target.value)} placeholder="Observaciones adicionales..." rows={3} />
          </div>

          {mode === 'create' && (
            <div className="space-y-2">
              <Label htmlFor="quantity">Cantidad a Crear *</Label>
              <Input
                id="quantity"
                type="number"
                min="1"
                max="1000"
                value={quantity}
                onChange={(e) => setQuantity(parseInt(e.target.value) || 1)}
                required
              />
            </div>
          )}

          {/* Checkbox para asignar a persona */}
          {mode === 'create' && quantity === 1 && formData.assignedPersonId && (
            <div className="flex items-center space-x-2 border rounded-lg p-3 bg-blue-50">
              <Checkbox 
                id="assignToPerson" 
                checked={assignToPersonChecked} 
                onCheckedChange={(c) => setAssignToPersonChecked(c === true)}
              />
              <Label htmlFor="assignToPerson" className="cursor-pointer font-medium">
                ¿Deseas asignarle a una persona de manera inmediata?
              </Label>
            </div>
          )}

          <DialogFooter>
            {serverError && <div className="w-full text-center text-sm text-rose-700 mb-2">{serverError}</div>}
            <Button type="button" onClick={() => onOpenChange(false)} disabled={loading} className="bg-white border border-gray-300 text-gray-900 hover:bg-gray-100">
              Cancelar
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Guardando...
                </>
              ) : mode === 'create' ? (
                'Crear Dispositivo'
              ) : (
                'Guardar Cambios'
              )}
            </Button>
          </DialogFooter>
        </form>

        {/* Modal para crear accesorio nuevo */}
        <DeviceFormModal
          open={showAccessoryModal}
          onOpenChange={(isOpen) => {
            setShowAccessoryModal(isOpen);
            if (!isOpen) setPendingNewAccessory(null);
          }}
          onSave={async (data) => {
            const created = await devicesApi.create(data);
            const map: Record<string, string> = {
              mouse: 'selectedMouseId',
              teclado: 'selectedTecladoId',
              monitor: 'selectedMonitorId',
              soporte: 'selectedStandId',
              'adaptador-memoria': 'selectedMemoryAdapterId',
              'adaptador-red': 'selectedNetworkAdapterId',
              hub: 'selectedHubId',
              mousepad: 'selectedMousepadId',
              'lector-codigos': 'selectedBarcodeReaderId',
              'cargador-laptop': 'selectedLaptopChargerId',
              'cargador-celular': 'selectedCellChargerId',
              'cable-carga': 'selectedChargingCableId',
            };
            const key = map[pendingNewAccessory || ''];
            if (key) handleAttributeChange(key, created.id);
            setShowAccessoryModal(false);
            setPendingNewAccessory(null);
            await reloadAvailableAccessories(formData.assignedPersonId ?? device?.assignedPersonId ?? null);
          }}
          mode="create"
          branches={branches}
          fixedType={pendingNewAccessory ?? undefined}
        />

        {/* Modal de imagen ampliada */}
        {expandedImage && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-70"
            onClick={() => setExpandedImage(null)}
          >
            <div className="relative" onClick={e => e.stopPropagation()}>
              <button
                className="absolute top-2 right-2 bg-white rounded-full p-1 shadow hover:bg-gray-200"
                onClick={() => setExpandedImage(null)}
                aria-label="Cerrar imagen"
              >
                <span style={{ fontSize: 24, fontWeight: 'bold', lineHeight: 1 }}>&times;</span>
              </button>
              <img
                src={expandedImage}
                alt="Imagen ampliada"
                className="max-w-[90vw] max-h-[80vh] rounded shadow-lg border bg-white"
                onError={e => {
                  (e.target as HTMLImageElement).src = 'https://via.placeholder.com/400?text=Sin+Imagen';
                }}
              />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>

    {/* Alert para confirmar asignación */}
    {pendingAssignment && (
      <AlertDialog open={true} onOpenChange={(open) => {
        if (!open) {
          setPendingAssignment(null);
          onOpenChange(false);
        }
      }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar Asignación</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Deseas asignar el dispositivo <strong>{pendingAssignment.deviceCode} - {pendingAssignment.deviceName}</strong> a <strong>{pendingAssignment.personName}</strong>?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => {
              setPendingAssignment(null);
              onOpenChange(false);
            }}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction onClick={async () => {
              try {
                // Asignar el dispositivo
                await assignmentsApi.create({
                  assetId: pendingAssignment.deviceId,
                  personId: pendingAssignment.personId,
                  branchId: formData.branchId || '',
                  assignmentDate: new Date().toISOString(),
                  deliveryCondition: 'good',
                  deliveryNotes: 'Asignación automática durante creación de dispositivo',
                });
                
                setPendingAssignment(null);
                onOpenChange(false);
              } catch (error) {
                console.error('Error asignando dispositivo:', error);
                alert('Error al asignar el dispositivo');
              }
            }}>
              Confirmar Asignación
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    )}
    </>
  );
}