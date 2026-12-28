import { JournalEntryForm } from "../form";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <JournalEntryForm key={id} id={id} />;
}
