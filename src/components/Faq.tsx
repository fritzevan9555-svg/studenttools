import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const items = [
  {
    q: "What is image metadata?",
    a: "Metadata is hidden information embedded in image files. It can include GPS coordinates, camera make and model, device identifiers, exact timestamps, software used for editing, and even thumbnails of the original photo.",
  },
  {
    q: "Why does removing metadata matter?",
    a: "Sharing photos online can unintentionally reveal where you live, what device you use, and when a photo was taken. Stripping metadata protects your privacy when posting to social media, forums, marketplaces, or sending images to people you don't fully trust.",
  },
  {
    q: "Are my images uploaded to a server?",
    a: "No. StudentTools processes everything locally in your browser using the HTML canvas. Your image never leaves your device.",
  },
  {
    q: "Which formats are supported?",
    a: "JPEG, PNG, and WebP. The cleaned image is saved in the same format you uploaded.",
  },
  {
    q: "Should I verify sensitive images?",
    a: "Yes. For highly sensitive material, we recommend inspecting the cleaned file with a dedicated EXIF viewer before sharing. StudentTools re-encodes pixels through a canvas, which removes embedded metadata, but you should always verify when stakes are high.",
  },
];

export const Faq = () => (
  <section className="space-y-6">
    <div className="text-center space-y-2">
      <h2 className="text-3xl font-semibold tracking-tight">Frequently asked questions</h2>
      <p className="text-muted-foreground">Everything you need to know about cleaning your images.</p>
    </div>
    <Accordion type="single" collapsible className="rounded-2xl bg-card border divide-y px-2 sm:px-6">
      {items.map((it, i) => (
        <AccordionItem key={i} value={`item-${i}`} className="border-0">
          <AccordionTrigger className="text-left font-medium hover:no-underline">
            {it.q}
          </AccordionTrigger>
          <AccordionContent className="text-muted-foreground leading-relaxed">
            {it.a}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  </section>
);
