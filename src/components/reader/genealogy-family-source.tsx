export function GenealogyFamilySource({ personId }: { personId: string }) {
  if (personId !== "sargon_isa_20_1" && personId !== "sennacherib_951") return null;
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      Assyrian history identifies Sargon II as Sennacherib’s father.{" "}
      <a
        className="underline underline-offset-2"
        href="https://www.metmuseum.org/exhibitions/listings/2014/assyria-to-iberia/blog/posts/sennacherib-and-jerusalem"
        target="_blank"
        rel="noopener noreferrer"
      >
        The Metropolitan Museum of Art
      </a>
    </p>
  );
}
