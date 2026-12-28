import { KwitansiForm } from "../form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <KwitansiForm key={id} id={id} />;
}
