import { useState, useEffect } from "react";
import Layout from "@/components/Layout";
import Pagination from '@/components/Pagination';
import { Button } from "@/components/ui/button";
import { DevicesTable } from '@/components/DevicesTable';
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { codigoDePersona } from "@/lib/nombrePersona";
import { coincideBusqueda } from "@/lib/buscar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Search, Plus, Pencil, Trash2, Download, History } from "lucide-react";
import { assignmentsApi, type FilaHistorialPersona } from "@/api/assignments";
import { type Person } from "@/data/mockDataExtended";
import { peopleApi, type CreatePersonDto } from "@/api/people";
import * as catalogsApi from "@/api/catalogs";
import PersonFormModal from "@/components/PeopleFormModal";
import { useToast } from "@/hooks/use-toast";
import { sortPeopleByName, sortBranchesByName, sortByString } from '@/lib/sort';
import { useSort } from '@/lib/useSort';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import PreviewPeopleReportModal from '@/reports/PreviewPeopleReportModal';

import { CodigoPersona } from '@/components/CodigoPersona';
const statusVariantMap = {
  active: 'success' as const,
  inactive: 'default' as const,
  suspended: 'destructive' as const,
};

const statusLabelMap = {
  active: 'Activo',
  inactive: 'Inactivo',
  suspended: 'Suspendido',
};

const fechaCorta = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('es-EC') : '');

// Historial de equipos: quién tiene HOY el equipo de esa fila. Si esta
// persona lo devolvió, se ve a quién le llegó (y, si cambió de manos más de
// una vez, a quién pasó primero).
function CeldaUsoActual({ fila }: { fila: FilaHistorialPersona }) {
  const uso = fila.usoActual;
  if (!uso) return <span className="text-muted-foreground">-</span>;
  const enUso = new Set(uso.personas.map((p) => p.id));
  const despues =
    fila.siguiente && !enUso.has(fila.siguiente.id) ? (
      <div className="text-[11px] text-muted-foreground mt-0.5">
        Después pasó a {fila.siguiente.nombre} ({fechaCorta(fila.siguiente.desde)})
      </div>
    ) : null;
  const personas = uso.personas.map((p) => (
    <div key={p.id}>
      <div className="text-sm font-medium leading-tight">{p.nombre}</div>
      <div className="text-[11px] text-muted-foreground">
        {[p.codigo ? `Cód. ${p.codigo}` : '', p.desde ? `desde ${fechaCorta(p.desde)}` : ''].filter(Boolean).join(' · ')}
      </div>
    </div>
  ));
  const insignia = (texto: string, clases: string) => (
    <Badge variant="outline" className={clases}>{texto}</Badge>
  );
  switch (uso.estado) {
    case 'propio':
      return insignia('Propio', 'bg-green-50 text-green-700 border-green-200');
    case 'compartido':
      return (
        <div>
          {insignia('Propio', 'bg-green-50 text-green-700 border-green-200')}
          <div className="text-[11px] text-muted-foreground mt-1">Compartido con:</div>
          {personas}
        </div>
      );
    case 'otra_persona':
      return (
        <div className="space-y-1">
          {personas.length ? personas : <span className="text-sm">Otra persona</span>}
          {despues}
        </div>
      );
    case 'prestado':
      return (
        <div className="space-y-1">
          {insignia('En préstamo', 'bg-amber-50 text-amber-700 border-amber-200')}
          {personas}
          {despues}
        </div>
      );
    case 'mantenimiento':
      return <div>{insignia('En mantenimiento', 'bg-amber-50 text-amber-700 border-amber-200')}{despues}</div>;
    case 'ti':
      return <div>{insignia('En T.I.', 'bg-blue-50 text-blue-700 border-blue-200')}{despues}</div>;
    case 'baja':
      return (
        <div title={uso.motivo || undefined}>
          {insignia('Dado de baja', 'bg-red-50 text-red-700 border-red-200')}
          {uso.fecha && <div className="text-[11px] text-muted-foreground mt-0.5">{fechaCorta(uso.fecha)}</div>}
          {despues}
        </div>
      );
    default:
      return <div>{insignia('Libre en bodega', 'bg-gray-50 text-gray-600 border-gray-200')}{despues}</div>;
  }
}

// Número(s) de chip que tenía el equipo MIENTRAS esta persona lo usó. Dual
// SIM = dos números a la vez; si cambió de número en el periodo se ve cada
// uno con su fecha.
function CeldaNumeros({ fila }: { fila: FilaHistorialPersona }) {
  const l = fila.lineas;
  if (!l) return <span className="text-muted-foreground">-</span>;
  const numeros = (nums: string[], ops: string[]) =>
    nums.length === 0 ? (
      <span className="text-xs text-muted-foreground">Sin chip</span>
    ) : (
      nums.map((n, k) => (
        <div key={k} className="font-mono text-xs whitespace-nowrap">
          {n}
          {ops[k] && <span className="ml-1 font-sans text-muted-foreground">· {ops[k]}</span>}
        </div>
      ))
    );
  if (l.periodos.length === 0) {
    return (
      <div className="text-[11px] text-muted-foreground">
        <div className="italic">Sin registro de esa fecha</div>
        {l.hoy && l.hoy.numeros.length > 0 && (
          <div className="mt-0.5">
            Hoy tiene:
            {numeros(l.hoy.numeros, l.hoy.operadoras)}
          </div>
        )}
      </div>
    );
  }
  const varios = l.periodos.length > 1;
  const ultimo = l.periodos.length - 1;
  return (
    <div className="space-y-1">
      {l.periodos.map((p, i) => (
        <div key={i}>
          {varios && (
            <div className="text-[11px] text-muted-foreground">
              {i === 0
                ? `hasta ${fechaCorta(p.hasta)}`
                : i === ultimo
                  ? `desde ${fechaCorta(p.desde)}`
                  : `${fechaCorta(p.desde)} – ${fechaCorta(p.hasta)}`}
            </div>
          )}
          {numeros(p.numeros, p.operadoras)}
        </div>
      ))}
      {/* Solo en lo ya devuelto: de lo que sigue en uso importa el número de hoy. */}
      {l.registroDesde && fila.returnDate && (
        <div className="text-[11px] italic text-muted-foreground">registro desde {fechaCorta(l.registroDesde)}</div>
      )}
    </div>
  );
}

export default function People() {
    // Estado para modal de dispositivos T.I.
    const [tiModalOpen, setTiModalOpen] = useState(false);
    const [tiDevices, setTiDevices] = useState([]);
    const [tiLoading, setTiLoading] = useState(false);
    const [tiPerson, setTiPerson] = useState<Person | null>(null);

    // Función para abrir modal y cargar dispositivos T.I. de la persona
    const openTiModal = async (person: Person) => {
      setTiPerson(person);
      setTiModalOpen(true);
      setTiLoading(true);
      try {
        if (person.tiAssetIds && person.tiAssetIds.length > 0) {
          // Traer todos los dispositivos y filtrar los de la persona
          const allAssetsRes = await import('@/api/devices').then(m => m.devicesApi.getAll(undefined, 1, 999999));
          const allAssets = Array.isArray(allAssetsRes) ? allAssetsRes : (allAssetsRes as any)?.data || [];
          const devices = allAssets.filter((a: any) => person.tiAssetIds.includes(a.id));
          setTiDevices(devices);
        } else {
          setTiDevices([]);
        }
      } catch (e) {
        setTiDevices([]);
      }
      setTiLoading(false);
    };
    // Historial de equipos de la persona (asignación y devolución)
    const [histOpen, setHistOpen] = useState(false);
    const [histPerson, setHistPerson] = useState<Person | null>(null);
    const [histRows, setHistRows] = useState<FilaHistorialPersona[]>([]);
    const [histLoading, setHistLoading] = useState(false);
    const openHistory = async (person: Person) => {
      setHistPerson(person);
      setHistRows([]);
      setHistOpen(true);
      setHistLoading(true);
      try {
        setHistRows(await assignmentsApi.getByPerson(person.id));
      } catch {
        setHistRows([]);
      }
      setHistLoading(false);
    };
    const fmtFecha = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('es-EC') : '');
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(5);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [branches, setBranches] = useState<Array<{ id: number; name: string }>>([]);
  const [departments, setDepartments] = useState<Array<{ id: number; name: string }>>([]);
  const [roles, setRoles] = useState<Array<{ id: number; name: string }>>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [selectedPerson, setSelectedPerson] = useState<Person | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [personToDelete, setPersonToDelete] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    loadData(page, limit);
  }, [page, limit]);

  const loadData = async (pageParam = 1, limitParam = 10) => {
    try {
      const [peopleRes, branchesData, departmentsData, rolesData] = await Promise.all([
        peopleApi.getAll(undefined, 999999),  // Sin paginación - traer todas las personas
        catalogsApi.getBranches(),
        catalogsApi.getDepartments(),
        catalogsApi.getRoles(),
      ]);

      // peopleRes can be either array or paginated object
      if (Array.isArray(peopleRes)) {
        const peopleWithBranchName = peopleRes.map((p: any) => ({
          ...p,
          branchName: p.branchName || (branchesData.find((b: any) => Number(b.id) === Number(p.branchId))?.name ?? '-')
        }));
        setPeople(sortPeopleByName(peopleWithBranchName));
        setTotalItems(peopleRes.length);
        setTotalPages(1);
      } else {
        const peopleWithBranchName = peopleRes.data.map((p: any) => ({
          ...p,
          branchName: p.branchName || (branchesData.find((b: any) => Number(b.id) === Number(p.branchId))?.name ?? '-')
        }));
        setPeople(sortPeopleByName(peopleWithBranchName));
        setTotalItems(peopleRes.data.length);
        setTotalPages(1);
        setPage(pageParam);
        setLimit(limitParam);
      }

      setBranches(sortBranchesByName(branchesData.map(b => ({ id: Number(b.id), name: b.name }))));
      setDepartments(sortByString(departmentsData.map(d => ({ id: Number(d.id), name: d.name })), d => d.name));
      setRoles(sortByString(rolesData.map(r => ({ id: Number(r.id), name: r.name })), r => r.name));
    } catch (error) {
      toast({
        title: "Error",
        description: "No se pudieron cargar los datos",
        variant: "destructive"
      });
    }
  };

  const handleCreate = async (data: CreatePersonDto) => {
    try {
      await peopleApi.create(data);
      await loadData();
      toast({
        title: "Éxito",
        description: "Persona creada correctamente"
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "No se pudo crear la persona",
        variant: "destructive"
      });
      throw error;
    }
  };

  const handleUpdate = async (data: CreatePersonDto) => {
    if (!selectedPerson) return;
    try {
      await peopleApi.update(selectedPerson.id, data);
      await loadData();
      toast({
        title: "Éxito",
        description: "Persona actualizada correctamente"
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "No se pudo actualizar la persona",
        variant: "destructive"
      });
      throw error;
    }
  };

  const handleDelete = async () => {
    if (!personToDelete) return;
    try {
      await peopleApi.delete(personToDelete);
      await loadData();
      toast({
        title: "Éxito",
        description: "Persona eliminada correctamente"
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);

      // Detectar errores comunes y mostrar mensajes amigables
      const isFk = /foreign key constraint|violates foreign key constraint/i.test(msg);
      const isAssignment = /assignment|assignmenthistory|AssignmentHistory|AssignmentHistory_personId_fkey|assignment_history/i.test(msg);
      const isCredential = /credential|credentials|Credential|Credentials_personId_fkey|credentials_personid_fkey/i.test(msg);

      if (isFk && isAssignment) {
        toast({
          title: "No se puede eliminar",
          description:
            "La persona tiene asignaciones activas. Finaliza o devuelve las asignaciones antes de eliminarla.",
          variant: "destructive",
        });
      } else if (isFk && isCredential) {
        toast({
          title: "No se puede eliminar",
          description:
            "La persona tiene credenciales activas. Elimina o desactiva las credenciales antes de eliminar este usuario.",
          variant: "destructive",
        });
      } else if (isFk) {
        toast({
          title: "No se puede eliminar",
          description:
            "La persona está relacionada con otros registros y no se puede eliminar actualmente.",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Error",
          description: "No se pudo eliminar la persona",
          variant: "destructive",
        });
      }
    } finally {
      setDeleteDialogOpen(false);
      setPersonToDelete(null);
    }
  };

  const openCreateModal = () => {
    setSelectedPerson(null);
    setModalMode('create');
    setModalOpen(true);
  };

  const openEditModal = (person: Person) => {
    setSelectedPerson(person);
    setModalMode('edit');
    setModalOpen(true);
  };

  const openDeleteDialog = (personId: string) => {
    setPersonToDelete(personId);
    setDeleteDialogOpen(true);
  };

  const openPreview = () => {
    setPreviewOpen(true);
  };

  // Se definen ANTES de usarse en el ordenamiento (sort.apply más abajo):
  // como son "const", referenciarlas antes de esta línea revienta con
  // "Cannot access before initialization" — eso rompía el ordenamiento por
  // Departamento/Rol/Sucursal (dejaba la página en blanco), pero no el de
  // Usuario/Cédula/Persona, que no las necesitan.
  const getBranchName = (id?: number) => {
    if (!id) return '-';
    const branch = branches.find(b => b.id === id);
    return branch?.name || '-';
  };

  const getDepartmentName = (id?: number) => {
    if (!id) return '-';
    const dept = departments.find(d => d.id === id);
    return dept?.name || '-';
  };

  const getRoleName = (id?: number) => {
    if (!id) return '-';
    const role = roles.find(r => r.id === id);
    return role?.name || '-';
  };

  // Nombre y apellido van juntos (`firstName lastName`) para que el nombre
  // completo coincida; coincideBusqueda además acepta las palabras en
  // cualquier orden y sin tildes.
  const filteredPeople = people.filter((person) => {
    if (!searchTerm.trim()) return true;
    return coincideBusqueda(searchTerm, [
      `${person.firstName || ''} ${person.lastName || ''}`,
      person.nationalId,
      person.username,
      codigoDePersona(person),
      person.observation,
      departments.find(d => d.id === person.departmentId)?.name,
      roles.find(r => r.id === person.roleId)?.name,
      branches.find(b => b.id === person.branchId)?.name,
      person.status,
      statusLabelMap[person.status],
    ]);
  });

  const sort = useSort();

  const displayedPeople = sort.apply(filteredPeople, {
    name: (p: any) => `${p.lastName || ''} ${p.firstName || ''}`.trim(),
    nationalId: (p: any) => p.nationalId || '',
    username: (p: any) => p.username || '',
    department: (p: any) => getDepartmentName(p.departmentId),
    role: (p: any) => getRoleName(p.roleId),
    branch: (p: any) => getBranchName(p.branchId),
    status: (p: any) => p.status || '',
  });

  // If backend returned paginated results totalPages>1, we use server pagination.
  // Otherwise (backend returned full array), apply client-side slicing.
  const effectiveTotalPages = totalPages > 1 ? totalPages : Math.max(1, Math.ceil(displayedPeople.length / limit));
  const paginatedPeople = totalPages > 1 ? displayedPeople : displayedPeople.slice((page - 1) * limit, page * limit);

  // Ensure current page is valid when filters or limits change
  useEffect(() => {
    if (page > effectiveTotalPages) setPage(1);
  }, [effectiveTotalPages, page]);

  const getInitials = (firstName: string, lastName: string) => {
    return `${firstName[0]}${lastName[0]}`.toUpperCase();
  };

  // Flechita junto a cada cabecera ordenable: tenue (↕) si no es la columna
  // activa (para que se note que se puede hacer clic ahí), y marcada
  // (▲/▼) en la que sí está ordenando ahora mismo.
  const flechaOrden = (key: string) => (
    <span style={{ opacity: sort.key === key ? 1 : 0.35, marginLeft: 4, display: 'inline-block' }}>
      {sort.key === key ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}
    </span>
  );

  return (
    <>
      <Layout>
        <div className="p-6 md:pl-0 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold">Personas</h1>
              <p className="text-muted-foreground mt-1">
                Gestión de usuarios y empleados
              </p>
            </div>
            <div className="flex gap-2">
              <Button 
                onClick={openPreview} 
                variant="destructive"
                className="gap-2"
              >
                <Download className="h-4 w-4" />
                Generar Reporte PDF
              </Button>
              <Button className="gap-2 bg-blue-600 hover:bg-blue-700 text-white" onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Agregar Persona
              </Button>
            </div>
          </div>

              <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
            <div className="lg:col-span-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder="Buscar por nombre, cédula, usuario, estado..."
                  className="pl-10"
                  value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
                />
              </div>
            </div>
            <div className="flex items-center justify-center bg-muted rounded-lg p-4">
                <div className="text-center">
                <p className="text-2xl font-bold">{displayedPeople.length}</p>
                <p className="text-sm text-muted-foreground">Personas</p>
              </div>
            </div>
          </div>

          <div className="border rounded-lg bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="cursor-pointer" onClick={() => sort.toggle('name')}>Persona{flechaOrden('name')}</TableHead>
                  <TableHead className="cursor-pointer" onClick={() => sort.toggle('nationalId')}>Cédula{flechaOrden('nationalId')}</TableHead>
                  <TableHead>Código</TableHead>
                  <TableHead>Código de persona</TableHead>
                  <TableHead className="cursor-pointer" onClick={() => sort.toggle('username')}>Usuario{flechaOrden('username')}</TableHead>
                  <TableHead className="cursor-pointer" onClick={() => sort.toggle('department')}>Departamento{flechaOrden('department')}</TableHead>
                  <TableHead className="cursor-pointer" onClick={() => sort.toggle('role')}>Rol{flechaOrden('role')}</TableHead>
                  <TableHead className="cursor-pointer" onClick={() => sort.toggle('branch')}>Sucursal{flechaOrden('branch')}</TableHead>
                  <TableHead className="cursor-pointer" onClick={() => sort.toggle('status')}>Estado{flechaOrden('status')}</TableHead>
                  <TableHead>Observación</TableHead>
                  <TableHead>T.I.</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedPeople.map((person) => (
                  <TableRow key={person.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar>
                          <AvatarFallback>
                            {getInitials(person.firstName, person.lastName)}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="font-medium">
                            {person.firstName} {person.lastName}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-sm">{person.nationalId}</TableCell>
                    <TableCell className="font-mono text-sm">{person.codigo || '-'}</TableCell>
                    <TableCell><CodigoPersona person={person} /></TableCell>
                    <TableCell className="text-sm">{person.username || '-'}</TableCell>
                    <TableCell className="text-sm">{getDepartmentName(person.departmentId)}</TableCell>
                    <TableCell className="text-sm">{getRoleName(person.roleId)}</TableCell>
                    <TableCell className="text-sm">{getBranchName(person.branchId)}</TableCell>
                    <TableCell>
                      <Badge variant={statusVariantMap[person.status]}>
                        {statusLabelMap[person.status]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm max-w-[200px] truncate" title={person.observation || '-'}>
                      {person.observation || '-'}
                    </TableCell>
                    <TableCell>
                      {person.tiAssetIds && person.tiAssetIds.length > 0 ? (
                        <Badge
                          variant="outline"
                          className="bg-blue-50 text-blue-700 border-blue-200 cursor-pointer hover:bg-blue-100"
                          onClick={() => openTiModal(person)}
                          title="Ver dispositivos T.I. asignados"
                        >
                          {person.tiAssetIds.length} activo{person.tiAssetIds.length > 1 ? 's' : ''}
                        </Badge>
                      ) : '-'}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0"
                          title="Historial de equipos"
                          onClick={() => openHistory(person)}
                        >
                          <History className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0"
                          onClick={() => openEditModal(person)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                          onClick={() => openDeleteDialog(person.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex items-center gap-4 w-full">
            <div className="flex-1" />
            <span className="text-sm text-muted-foreground text-center">Página {page} / {effectiveTotalPages}</span>
            <div className="flex-1 flex justify-end">
              <Pagination
                page={page}
                totalPages={effectiveTotalPages}
                onPageChange={(p) => setPage(p)}
                limit={limit}
                onLimitChange={(l) => { setLimit(l); setPage(1); }}
                limits={[5,10,15,20]}
              />
            </div>
          </div>

          {filteredPeople.length === 0 && (
            <div className="text-center py-12">
              <h3 className="text-lg font-semibold mb-2">No se encontraron personas</h3>
              <p className="text-muted-foreground">
                Intenta con otros términos de búsqueda
              </p>
            </div>
          )}
        </div>

      {/* Modal de dispositivos T.I. */}
      {tiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40">
          <div className="bg-white rounded-lg shadow-lg max-w-2xl w-full p-6 relative">
            <button
              className="absolute top-2 right-2 text-gray-500 hover:text-gray-700"
              onClick={() => setTiModalOpen(false)}
              aria-label="Cerrar"
            >
              ×
            </button>
            <h2 className="text-xl font-bold mb-2">Dispositivos T.I. asignados</h2>
            <p className="mb-4 text-muted-foreground">
              {tiPerson?.firstName} {tiPerson?.lastName} ({tiPerson?.username})
            </p>
            {tiLoading ? (
              <div className="text-center py-8">Cargando dispositivos...</div>
            ) : tiDevices.length > 0 ? (
              <DevicesTable devices={tiDevices} showCode={true} />
            ) : (
              <div className="text-center py-8 text-muted-foreground">No hay dispositivos T.I. asignados.</div>
            )}
          </div>
        </div>
      )}

      {/* Modal de historial de equipos */}
      {histOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40" onClick={() => setHistOpen(false)}>
          <div className="bg-white rounded-lg shadow-lg max-w-6xl w-full p-6 relative max-h-[85vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <button className="absolute top-2 right-3 text-gray-500 hover:text-gray-700 text-xl" onClick={() => setHistOpen(false)} aria-label="Cerrar">×</button>
            <h2 className="text-xl font-bold mb-1">Historial de equipos</h2>
            <p className="mb-4 text-muted-foreground">{histPerson?.firstName} {histPerson?.lastName}</p>
            {histLoading ? (
              <div className="text-center py-8">Cargando historial...</div>
            ) : histRows.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">Esta persona no ha tenido equipos asignados.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Código</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Marca / Modelo</TableHead>
                    <TableHead>Serie</TableHead>
                    {histRows.some((h) => h.lineas) && <TableHead>Número(s)</TableHead>}
                    <TableHead>Asignado</TableHead>
                    <TableHead>Finalizado</TableHead>
                    <TableHead>Ahora lo tiene</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {histRows.map((h) => (
                    <TableRow key={h.id} className="align-top">
                      <TableCell className="font-mono text-sm">{h.asset?.assetCode || '-'}</TableCell>
                      <TableCell className="text-sm">{h.asset?.assetType || '-'}</TableCell>
                      <TableCell className="text-sm">{[h.asset?.brand, h.asset?.model].filter(Boolean).join(' ') || '-'}</TableCell>
                      <TableCell className="font-mono text-xs">{h.asset?.serialNumber || '-'}</TableCell>
                      {histRows.some((r) => r.lineas) && (
                        <TableCell><CeldaNumeros fila={h} /></TableCell>
                      )}
                      <TableCell className="text-sm">{fmtFecha(h.assignmentDate)}</TableCell>
                      <TableCell className="text-sm">
                        {h.returnDate ? fmtFecha(h.returnDate) : <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">En uso</Badge>}
                      </TableCell>
                      <TableCell><CeldaUsoActual fila={h} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      )}

      </Layout>

      <PersonFormModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        onSave={modalMode === 'create' ? handleCreate : handleUpdate}
        person={selectedPerson}
        mode={modalMode}
        departments={departments}
        roles={roles}
        branches={branches}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminará permanentemente la persona.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal de Previsualización del Reporte */}
      {previewOpen && (
        <PreviewPeopleReportModal
          people={people}
          branches={branches}
          departments={departments}
          roles={roles}
          onClose={() => setPreviewOpen(false)}
          toast={toast}
        />
      )}
    </>
  );
}