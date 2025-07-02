export default function TestPage({
  params
}: {
  params: Promise<{ locale: string }>
}) {
  return (
    <div>
      <h1>Test Page</h1>
      <p>This is a test page to verify routing works.</p>
      <p>Params type: {typeof params}</p>
    </div>
  )
}