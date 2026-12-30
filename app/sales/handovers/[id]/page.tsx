import { HandoverForm } from "../form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <HandoverForm key={id} id={id} />;
}
