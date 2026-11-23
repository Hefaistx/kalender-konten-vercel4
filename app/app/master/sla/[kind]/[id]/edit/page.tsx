import { notFound } from 'next/navigation';
import MasterSlaForm from '../../../../../components/MasterSlaForm';
import { isMasterKind } from '@/lib/sla-master-config';

export default async function EditMasterSlaPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (!isMasterKind(kind) || !Number.isInteger(Number(id))) notFound();
  return <MasterSlaForm kind={kind} id={id} />;
}
