import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Home from "./pages/Home.tsx";
import Index from "./pages/Index.tsx";
import NotFound from "./pages/NotFound.tsx";
import PdfToolkit from "./pages/PdfToolkit.tsx";
import MediaCompressor from "./pages/MediaCompressor.tsx";
import HandText from "./pages/HandText.tsx";
import WritingErrorAdder from "./pages/WritingErrorAdder.tsx";
import SimilarityChecker from "./pages/SimilarityChecker.tsx";
import BackgroundRemover from "./pages/BackgroundRemover.tsx";
import ImageUpscaler from "./pages/ImageUpscaler.tsx";
import ParaphraserHumanizer from "./pages/ParaphraserHumanizer.tsx";
import FileConverter from "./pages/FileConverter.tsx";
import VideoEditor from "./pages/VideoEditor.tsx";
import PptGenerator from "./pages/PptGenerator.tsx";
import VideoTranscript from "./pages/VideoTranscript.tsx";
import DataRecovery from "./pages/DataRecovery.tsx";
import { AdsterraSocialBar } from "./components/ads/AdsterraSocialBar";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AdsterraSocialBar />

      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/image-cleaner" element={<Index />} />
          <Route path="/pdf-toolkit" element={<PdfToolkit />} />
          <Route path="/pdf-toolkit/:tool" element={<PdfToolkit />} />
          <Route path="/media-compressor" element={<MediaCompressor />} />
          <Route path="/media-compressor/:tool" element={<MediaCompressor />} />
          <Route path="/handtext" element={<HandText />} />
          <Route path="/writing-error-adder" element={<WritingErrorAdder />} />
          <Route path="/similarity-checker" element={<SimilarityChecker />} />
          <Route path="/background-remover" element={<BackgroundRemover />} />
          <Route path="/image-upscaler" element={<ImageUpscaler />} />
          <Route path="/tools/paraphraser-humanizer" element={<ParaphraserHumanizer />} />
          <Route path="/file-converter" element={<FileConverter />} />
          <Route path="/video-editor" element={<VideoEditor />} />
          <Route path="/ppt-generator" element={<PptGenerator />} />
          <Route path="/video-transcript" element={<VideoTranscript />} />
          <Route path="/data-recovery" element={<DataRecovery />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
