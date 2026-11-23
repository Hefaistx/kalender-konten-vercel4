import { notFound } from 'next/navigation';
import MasterSlaForm from '../../../../components/MasterSlaForm';
import { isMasterKind } from '@/lib/sla-master-config';

export default async function TambahMasterSlaPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!isMasterKind(kind)) notFound();
  return <MasterSlaForm kind={kind} />;
}
