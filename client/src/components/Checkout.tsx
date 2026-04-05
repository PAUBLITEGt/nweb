import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useApp } from "@/lib/context";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Upload, CheckCircle2, CreditCard, Landmark, MessageCircle, LogIn, Eye, EyeOff, AlertTriangle, Wallet, Tag, X, ChevronLeft, Star, Clock, User } from "lucide-react";

type Review = { id: string; userName: string; rating: number; comment: string; createdAt: string };

interface CheckoutProps {
  product: any;
  onClose: () => void;
}

type GlobalPaymentMethod = {
  id: string;
  name: string;
  type: string;
  accountNumber: string;
  accountName: string;
  instructions: string;
  logo: string;
  isActive: boolean;
  order: number;
};

export default function Checkout({ product, onClose }: CheckoutProps) {
  const { refreshData, settings } = useApp() as any;
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const [step, setStep] = useState(1);
  const [globalPaymentMethods, setGlobalPaymentMethods] = useState<GlobalPaymentMethod[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<string>(
    product.showWhatsapp !== false ? "whatsapp" : ""
  );
  const whatsappNumber = settings?.whatsappNumber || "50237871216";
  const [customerName, setCustomerName] = useState(user?.firstName ? `${user.firstName} ${user.lastName || ""}`.trim() : "");
  const [customerWhatsapp, setCustomerWhatsapp] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPassword, setCustomerPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [screenshotUrl, setScreenshotUrl] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [orderRef] = useState(() => Math.random().toString(36).substring(2, 6).toUpperCase());
  const [walletBalance, setWalletBalance] = useState(0);
  const [payingWithWallet, setPayingWithWallet] = useState(false);
  const [discountCode, setDiscountCode] = useState("");
  const [discountApplied, setDiscountApplied] = useState<{ type: string; value: number; description: string } | null>(null);
  const [discountChecking, setDiscountChecking] = useState(false);
  const [paypalClientId, setPaypalClientId] = useState<string | null>(null);
  const [paypalProcessing, setPaypalProcessing] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStep, setProcessingStep] = useState(0);
  const [processingIsWallet, setProcessingIsWallet] = useState(false);
  const processingStartRef = useRef<number>(0);
  const [credDelivered, setCredDelivered] = useState(false);
  const [deliveredCredInfo, setDeliveredCredInfo] = useState<{ email: string; password: string; instructions?: string | null } | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewsAvg, setReviewsAvg] = useState(0);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewHover, setReviewHover] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);

  const finalPrice = discountApplied
    ? discountApplied.type === "percentage"
      ? Math.max(0, Math.round(product.price * (1 - discountApplied.value / 100)))
      : Math.max(0, product.price - discountApplied.value)
    : product.price;

  const applyDiscount = async () => {
    if (!discountCode.trim()) return;
    setDiscountChecking(true);
    try {
      const res = await fetch("/api/discount-codes/validate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: discountCode }),
      });
      const data = await res.json();
      if (res.ok && data.valid) {
        setDiscountApplied({ type: data.discountType, value: data.discountValue, description: data.description });
        toast.success(`¡Código aplicado! ${data.discountType === "percentage" ? `${data.discountValue}% de descuento` : `Q${data.discountValue} de descuento`}`);
      } else {
        toast.error(data.error || "Código no válido");
      }
    } catch { toast.error("Error al validar el código"); } finally { setDiscountChecking(false); }
  };

  const removeDiscount = () => { setDiscountApplied(null); setDiscountCode(""); };

  useEffect(() => {
    fetch("/api/recharge-payment-methods/active")
      .then(r => r.ok ? r.json() : [])
      .then((methods: GlobalPaymentMethod[]) => {
        let filtered = methods;
        try {
          const ids: string[] = JSON.parse(product.paymentMethodIds || "[]");
          if (ids.length > 0) {
            filtered = methods.filter(m => ids.includes(m.id));
          }
        } catch {}
        setGlobalPaymentMethods(filtered);
        if (product.showWhatsapp === false && !paymentMethod && filtered.length > 0) {
          setPaymentMethod(filtered[0].id);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      fetch("/api/user/balance", { credentials: "include" })
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d) setWalletBalance(d.balance); })
        .catch(() => {});
    }
  }, [isAuthenticated]);

  useEffect(() => {
    fetch("/api/paypal/config")
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.clientId) setPaypalClientId(d.clientId); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch(`/api/products/${product.id}/reviews`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) { setReviews(d.reviews || []); setReviewsAvg(d.avg || 0); } })
      .catch(() => {});
  }, [product.id]);

  const handleSubmitReview = async () => {
    if (!reviewRating) { toast.error("Selecciona una calificación"); return; }
    if (reviewComment.trim().length < 5) { toast.error("El comentario debe tener al menos 5 caracteres"); return; }
    setReviewSubmitting(true);
    try {
      const res = await fetch(`/api/products/${product.id}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ rating: reviewRating, comment: reviewComment.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        setReviewSubmitted(true);
        setReviews(prev => [data, ...prev]);
        toast.success("¡Gracias por tu reseña!");
      } else {
        toast.error(data.error || "Error al guardar reseña");
      }
    } catch { toast.error("Error al guardar reseña"); } finally { setReviewSubmitting(false); }
  };

  const handlePayPalSuccess = async (paypalOrderId: string, payerName: string) => {
    setPaypalProcessing(true);
    try {
      const captureRes = await fetch(`/api/paypal/capture-order/${paypalOrderId}`, { method: "POST" });
      if (!captureRes.ok) throw new Error("Error al capturar pago");
      const orderRes = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: customerName || payerName || "Cliente PayPal",
          customerPhone: customerWhatsapp ? `502${customerWhatsapp}` : "",
          productId: product.id,
          productName: product.name,
          price: finalPrice,
          paymentMethod: "paypal",
          deliveryMethod: "whatsapp",
          deliveryContact: customerWhatsapp ? `502${customerWhatsapp}` : "",
          paymentScreenshot: "",
          customerEmail: customerEmail || "",
          customerPassword: customerPassword || "",
          status: "pending",
          orderRef: orderRef,
        }),
      });
      if (!orderRes.ok) throw new Error("Error al registrar pedido");
      const orderData = await orderRes.json();
      if (isAuthenticated && orderData?.id) {
        if (orderData.credDelivered) {
          setCredDelivered(true);
          setDeliveredCredInfo({ email: orderData.credentialEmail, password: orderData.credentialPassword, instructions: orderData.credentialInstructions });
        }
        try {
          await fetch("/api/user/subscriptions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              productId: product.id,
              productName: product.name,
              productImage: product.image || "",
              price: finalPrice,
              status: orderData.credDelivered ? "active" : "pending",
              orderId: orderData.id,
              credentialEmail: orderData.credentialEmail || "",
              credentialPassword: orderData.credentialPassword || "",
              credentialInstructions: orderData.credentialInstructions || "",
            }),
          });
        } catch (e) {}
        if (discountApplied && discountCode) {
          fetch("/api/discount-codes/use", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: discountCode }) }).catch(() => {});
        }
      }
      setStep(3);
      refreshData();
    } catch (error) {
      toast.error("Error al procesar el pago. Contacta al administrador.");
    } finally {
      setPaypalProcessing(false);
    }
  };

  const startProcessingAnimation = (isWallet: boolean) => {
    const MIN_MS = 7000;
    processingStartRef.current = Date.now();
    setIsProcessing(true);
    setProcessingStep(0);
    setProcessingIsWallet(isWallet);
    const delays = [1300, 2600, 3900, 5200];
    delays.forEach((d, i) => setTimeout(() => setProcessingStep(i + 1), d));
    return (fn: () => void) => {
      const elapsed = Date.now() - processingStartRef.current;
      const remaining = Math.max(0, MIN_MS - elapsed);
      setTimeout(() => { setIsProcessing(false); fn(); }, remaining);
    };
  };

  const handleWalletPurchase = async () => {
    if (!customerName) {
      toast.error("Completa tu nombre");
      return;
    }
    if (walletBalance < product.price) {
      toast.error("Saldo insuficiente. Recarga tu saldo desde tu perfil.");
      return;
    }
    const applyResult = startProcessingAnimation(true);
    setPayingWithWallet(true);
    try {
      const res = await fetch("/api/orders/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          customerName,
          customerPhone: customerWhatsapp ? `502${customerWhatsapp}` : "",
          productId: product.id,
          productName: product.name,
          price: finalPrice,
          paymentMethod: "saldo",
          deliveryMethod: customerWhatsapp ? "whatsapp" : "perfil",
          deliveryContact: customerWhatsapp ? `502${customerWhatsapp}` : "",
          customerEmail: customerEmail || "",
          customerPassword: customerPassword || "",
          orderRef,
          sellerId: product.sellerId || undefined,
        }),
      });
      if (res.ok) {
        const orderData = await res.json();
        if (orderData?.id) {
          if (orderData.credDelivered) {
            setCredDelivered(true);
            setDeliveredCredInfo({ email: orderData.credentialEmail, password: orderData.credentialPassword, instructions: orderData.credentialInstructions });
          }
          try {
            await fetch("/api/user/subscriptions", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              body: JSON.stringify({
                productId: product.id,
                productName: product.name,
                productImage: product.image || "",
                price: finalPrice,
                status: "active",
                orderId: orderData.id,
                credentialEmail: orderData.credentialEmail || "",
                credentialPassword: orderData.credentialPassword || "",
                credentialInstructions: orderData.credentialInstructions || "",
              }),
            });
          } catch {}
          if (discountApplied && discountCode) {
            fetch("/api/discount-codes/use", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: discountCode }) }).catch(() => {});
          }
        }
        applyResult(() => { setPayingWithWallet(false); setStep(3); refreshData(); });
      } else {
        const err = await res.json();
        applyResult(() => { setPayingWithWallet(false); toast.error(err.error || "Error al procesar pago con saldo"); });
      }
    } catch {
      applyResult(() => { setPayingWithWallet(false); toast.error("Error al procesar pago"); });
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("isHero", "false");

    try {
      const res = await fetch("/api/multimedia/upload", {
        method: "POST",
        body: formData,
      });
      if (res.ok) {
        const data = await res.json();
        setScreenshotUrl(data.url);
        toast.success("Captura subida correctamente");
      }
    } catch (error) {
      toast.error("Error al subir la captura");
    } finally {
      setIsUploading(false);
    }
  };

  const handleSubmit = async () => {
    if (!customerName || !customerWhatsapp || !screenshotUrl) {
      toast.error("Completa todos los campos y sube el comprobante");
      return;
    }

    const selectedGlobalMethod = globalPaymentMethods.find(m => m.id === paymentMethod);
    const paymentMethodName = selectedGlobalMethod ? selectedGlobalMethod.name : paymentMethod;
    const applyResult = startProcessingAnimation(false);

    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          customerPhone: `502${customerWhatsapp}`,
          productId: product.id,
          productName: product.name,
          price: finalPrice,
          paymentMethod: paymentMethodName,
          deliveryMethod: "whatsapp",
          deliveryContact: `502${customerWhatsapp}`,
          paymentScreenshot: screenshotUrl,
          customerEmail: customerEmail || "",
          customerPassword: customerPassword || "",
          status: "pending",
          orderRef: orderRef,
        }),
      });

      if (res.ok) {
        const orderData = await res.json();
        if (isAuthenticated && orderData?.id) {
          if (orderData.credDelivered) {
            setCredDelivered(true);
            setDeliveredCredInfo({ email: orderData.credentialEmail, password: orderData.credentialPassword, instructions: orderData.credentialInstructions });
          }
          try {
            await fetch("/api/user/subscriptions", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              body: JSON.stringify({
                productId: product.id,
                productName: product.name,
                productImage: product.image || "",
                price: finalPrice,
                status: orderData.credDelivered ? "active" : "pending",
                orderId: orderData.id,
                credentialEmail: orderData.credentialEmail || "",
                credentialPassword: orderData.credentialPassword || "",
                credentialInstructions: orderData.credentialInstructions || "",
              }),
            });
          } catch (e) {}
          if (discountApplied && discountCode) {
            fetch("/api/discount-codes/use", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: discountCode }) }).catch(() => {});
          }
        }
        applyResult(() => { setStep(3); refreshData(); });
      } else {
        applyResult(() => toast.error("Error al procesar el pedido"));
      }
    } catch (error) {
      applyResult(() => toast.error("Error al procesar el pedido"));
    }
  };

  const getMethodStyle = (type: string) => {
    const t = type?.toLowerCase();
    if (t === "binance") return { color: "#F3BA2F", bgClass: "bg-yellow-50", borderClass: "border-yellow-200", textClass: "text-[#F3BA2F]" };
    if (t === "banrural") return { color: "#00843D", bgClass: "bg-green-50", borderClass: "border-green-200", textClass: "text-[#00843D]" };
    if (t === "bac") return { color: "#E31E24", bgClass: "bg-red-50", borderClass: "border-red-200", textClass: "text-[#E31E24]" };
    if (t === "bi" || t === "banco industrial") return { color: "#004A99", bgClass: "bg-blue-50", borderClass: "border-blue-200", textClass: "text-[#004A99]" };
    return { color: "#334155", bgClass: "bg-slate-50", borderClass: "border-slate-200", textClass: "text-slate-700" };
  };

  const getPaymentInstructions = () => {
    if (paymentMethod === "whatsapp") {
      return <p className="font-bold text-slate-900">Contactar por WhatsApp para instrucciones de pago.</p>;
    }

    const gm = globalPaymentMethods.find(m => m.id === paymentMethod);
    if (gm) {
      const style = getMethodStyle(gm.type);
      const isBinance = gm.type?.toLowerCase() === "binance";
      return (
        <div className="space-y-3">
          {/* Bank name badge */}
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 shadow-md" style={{ backgroundColor: style.color }}>
              <span className="text-white font-black text-xs uppercase">{(gm.name || gm.type || "").slice(0, 2)}</span>
            </div>
            <div>
              <p className="font-black text-base text-slate-900">{gm.name}</p>
              <p className="text-xs text-slate-400">{isBinance ? "Pago con criptomoneda" : "Transferencia bancaria"}</p>
            </div>
          </div>

          {/* Account name */}
          {gm.accountName && (
            <div className="rounded-2xl p-4 bg-slate-50 border-2 border-slate-200">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Titular de la cuenta</p>
              <p className="font-black text-xl text-slate-900">{gm.accountName}</p>
            </div>
          )}

          {/* Account number — BIG and prominent */}
          {gm.accountNumber && (
            <div className="rounded-2xl p-5 border-2 shadow-sm" style={{ backgroundColor: style.bgClass.replace("bg-", "").includes("-") ? undefined : style.bgClass, borderColor: style.color + "40", background: `${style.color}12` }}>
              <p className="text-[10px] font-black uppercase tracking-widest mb-2" style={{ color: style.color }}>
                {isBinance ? "ID de Pago Binance" : "Número de cuenta"}
              </p>
              <p className="font-black text-2xl tracking-wide break-all" style={{ color: style.color }}>{gm.accountNumber}</p>
              <p className="text-xs text-slate-500 mt-1.5">{isBinance ? "Ingresa este número en Binance Pay" : `Transfiere exactamente Q${finalPrice} a esta cuenta`}</p>
            </div>
          )}

          {/* Reference code */}
          <div className="rounded-2xl p-5 bg-orange-50 border-2 border-orange-300 shadow-sm">
            <p className="text-[10px] font-black uppercase tracking-widest text-orange-500 mb-2">Código de referencia</p>
            <p className="font-black text-2xl font-mono text-orange-600 tracking-widest">{orderRef}</p>
            <p className="text-xs text-orange-700/70 mt-1.5 font-medium">⚠ Escríbelo en la descripción o nota de tu pago</p>
          </div>

          {/* Instructions */}
          {gm.instructions && (
            <div className="flex gap-3 rounded-2xl p-4 border border-slate-200 bg-white shadow-sm">
              <div className="w-1.5 rounded-full shrink-0 mt-1" style={{ backgroundColor: style.color }} />
              <p className="text-sm text-slate-600 leading-relaxed">{gm.instructions}</p>
            </div>
          )}
        </div>
      );
    }

    return <p className="font-bold text-slate-900">Contactar por WhatsApp para instrucciones.</p>;
  };

  if (isAuthLoading) {
    return (
      <Dialog open={true} onOpenChange={() => onClose()}>
        <DialogContent className="max-w-md bg-white rounded-3xl overflow-hidden p-0 border-none shadow-2xl">
          <div className="p-8 text-center space-y-5">
            <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto animate-pulse" />
            <p className="text-slate-400 font-medium text-sm">Verificando sesión...</p>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (!isAuthenticated) {
    return (
      <Dialog open={true} onOpenChange={() => onClose()}>
        <DialogContent className="max-w-md bg-white rounded-3xl overflow-hidden p-0 border-none shadow-2xl">
          <div className="p-8 text-center space-y-5">
            <div className="w-16 h-16 bg-[#ea580c]/10 rounded-full flex items-center justify-center mx-auto">
              <LogIn className="w-8 h-8 text-[#ea580c]" />
            </div>
            <h2 className="text-2xl font-black uppercase tracking-tight">Inicia Sesion</h2>
            <p className="text-slate-500 font-medium text-sm">
              Para comprar <strong className="text-slate-800">{product.name}</strong> necesitas iniciar sesion o crear una cuenta primero.
            </p>
            <div className="flex flex-col gap-3">
              <a href="/auth">
                <Button className="w-full h-12 rounded-xl font-black uppercase bg-[#ea580c] hover:bg-[#ea580c]/90">
                  <LogIn className="w-4 h-4 mr-2" /> Iniciar Sesion / Registrarse
                </Button>
              </a>
              <Button variant="outline" className="w-full h-10 rounded-xl font-bold" onClick={onClose}>
                Cancelar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  const walletWords = [
    { text: "Verificando tu saldo...", sub: "Comprobando fondos disponibles" },
    { text: "Procesando el pago...", sub: "Descontando del saldo" },
    { text: "Entregando tu suscripción...", sub: "Buscando credenciales" },
    { text: "Activando acceso...", sub: "Configurando tu cuenta" },
    { text: "¡Compra exitosa!", sub: "Preparando tu información" },
  ];
  const orderWords = [
    { text: "Enviando tu pedido...", sub: "Conectando con el servidor" },
    { text: "Verificando información...", sub: "Validando datos del comprobante" },
    { text: "Validando comprobante...", sub: "Revisando el pago" },
    { text: "Notificando al equipo...", sub: "Asignando tu pedido" },
    { text: "¡Pedido recibido!", sub: "Preparando confirmación" },
  ];
  const processingWords = processingIsWallet ? walletWords : orderWords;

  return (
    <Dialog open={true} onOpenChange={() => !isProcessing && onClose()}>
      <DialogContent className="max-w-md bg-white rounded-3xl overflow-hidden p-0 border-none shadow-2xl max-h-[90vh] flex flex-col [&>button.absolute]:hidden">

        {/* ── PROCESSING SCREEN (replaces content while processing) ── */}
        {isProcessing ? (
          <div className="flex flex-col items-center justify-center min-h-[520px] px-8"
            style={{ background: "linear-gradient(135deg, #0f172a 0%, #1e293b 60%, #0f172a 100%)" }}>
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 rounded-full pointer-events-none"
              style={{ background: "radial-gradient(circle, rgba(234,88,12,0.15) 0%, transparent 70%)" }} />

            <div className="relative w-36 h-36 flex items-center justify-center mb-8">
              {[0, 1, 2].map(i => (
                <motion.div
                  key={i}
                  className="absolute rounded-full border-2"
                  style={{
                    width: 56 + i * 28, height: 56 + i * 28,
                    borderColor: i === 0 ? "#ea580c" : i === 1 ? "rgba(234,88,12,0.4)" : "rgba(234,88,12,0.15)",
                    borderStyle: i === 0 ? "solid" : "dashed",
                  }}
                  animate={{ rotate: i % 2 === 0 ? 360 : -360 }}
                  transition={{ duration: 1.6 + i * 0.7, repeat: Infinity, ease: "linear" }}
                />
              ))}
              <motion.div
                className="relative w-14 h-14 rounded-full flex items-center justify-center"
                style={{ background: "linear-gradient(135deg, #ea580c, #c2410c)" }}
                animate={{ scale: [1, 1.08, 1] }}
                transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
              >
                <CheckCircle2 className="w-7 h-7 text-white" />
              </motion.div>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={processingStep}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -14 }}
                transition={{ duration: 0.4 }}
                className="text-center"
              >
                <p className="text-white text-xl font-black tracking-tight mb-1">
                  {processingWords[processingStep]?.text}
                </p>
                <p className="text-white/40 text-sm font-medium">
                  {processingWords[processingStep]?.sub}
                </p>
              </motion.div>
            </AnimatePresence>

            <div className="flex items-center gap-2 mt-8">
              {processingWords.map((_, i) => (
                <motion.div
                  key={i}
                  className="rounded-full h-2"
                  style={{ background: i <= processingStep ? "#ea580c" : "rgba(255,255,255,0.15)" }}
                  animate={{ width: i === processingStep ? 20 : 8 }}
                  transition={{ duration: 0.3 }}
                />
              ))}
            </div>
          </div>
        ) : (
        <div className="overflow-y-auto flex-1 custom-scrollbar">
          {step === 1 && (
            <div>
              <div className="bg-gradient-to-br from-slate-900 to-slate-800 px-6 pt-8 pb-7 text-white relative overflow-hidden">
                <div className="absolute inset-0 opacity-10" style={{backgroundImage:"radial-gradient(circle at 80% 20%, #ea580c 0%, transparent 60%)"}} />
                <button onClick={onClose} className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 transition-colors">
                  <X className="w-4 h-4 text-white" />
                </button>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/40 mb-2">Sesión de Pago</p>
                <p className="text-base font-black text-white leading-tight mb-5">{product.name}</p>
                <div className="flex items-center gap-3">
                  <div>
                    {discountApplied && <p className="text-sm line-through text-white/30 font-bold mb-0.5">Q{product.price}</p>}
                    <div className="flex items-baseline gap-2">
                      <span className="text-[42px] font-black tracking-tight leading-none">Q{finalPrice}</span>
                      {discountApplied && (
                        <span className="bg-green-400 text-green-900 text-xs font-black px-2 py-0.5 rounded-lg">
                          {discountApplied.type === "percentage" ? `-${discountApplied.value}%` : `-Q${discountApplied.value}`}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-white/40 font-semibold mt-1">${product.priceUsd || Math.round(finalPrice / 7.75)} USD{product.isMonthly !== false ? " / mes" : ""}</p>
                  </div>
                </div>
              </div>

              <div className="px-6 py-5">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">¿Cómo deseas pagar?</p>
                <div className="grid grid-cols-1 gap-2.5">
                  {product.showWhatsapp !== false && (
                    <button
                      onClick={() => setPaymentMethod("whatsapp")}
                      className={`flex items-center gap-4 px-4 py-4 rounded-2xl border-2 transition-all text-left ${paymentMethod === "whatsapp" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-800 hover:border-slate-400"}`}
                    >
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${paymentMethod === "whatsapp" ? "bg-white/20" : "bg-green-50"}`}>
                        <MessageCircle className={`w-5 h-5 ${paymentMethod === "whatsapp" ? "text-white" : "text-green-600"}`} />
                      </div>
                      <div>
                        <p className="font-black text-sm">WhatsApp</p>
                        <p className={`text-xs ${paymentMethod === "whatsapp" ? "text-white/60" : "text-slate-400"}`}>Coordinar pago directo</p>
                      </div>
                      {paymentMethod === "whatsapp" && <div className="ml-auto w-5 h-5 rounded-full bg-white/30 flex items-center justify-center"><div className="w-2.5 h-2.5 rounded-full bg-white" /></div>}
                    </button>
                  )}

                  {globalPaymentMethods.map((gm) => {
                    const style = getMethodStyle(gm.type);
                    const isSelected = paymentMethod === gm.id;
                    const isBinance = gm.type?.toLowerCase() === "binance";
                    return (
                      <button
                        key={gm.id}
                        onClick={() => setPaymentMethod(gm.id)}
                        className={`flex items-center gap-4 px-4 py-4 rounded-2xl border-2 transition-all text-left ${isSelected ? `text-${isBinance ? "black" : "white"}` : "border-slate-200 bg-white text-slate-800"}`}
                        style={isSelected ? { borderColor: style.color, backgroundColor: style.color } : {}}
                      >
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${isSelected ? (isBinance ? "bg-black/10" : "bg-white/20") : style.bgClass}`}
                        >
                          {gm.logo ? (
                            <img src={gm.logo} alt={gm.name} className="w-6 h-6 object-contain" />
                          ) : (
                            <Landmark className={`w-5 h-5`} style={{ color: isSelected ? (isBinance ? "#000" : "#fff") : style.color }} />
                          )}
                        </div>
                        <div>
                          <p className="font-black text-sm">{gm.name}</p>
                          <p className={`text-xs ${isSelected ? (isBinance ? "text-black/60" : "text-white/60") : "text-slate-400"}`}>
                            {gm.type?.toLowerCase() === "binance" ? "Crypto / USDT" : "Transferencia bancaria"}
                          </p>
                        </div>
                        {isSelected && (
                          <div className="ml-auto w-5 h-5 rounded-full bg-white/30 flex items-center justify-center">
                            <div className="w-2.5 h-2.5 rounded-full bg-white" />
                          </div>
                        )}
                      </button>
                    );
                  })}

                  {walletBalance > 0 && (
                    <button
                      onClick={() => setPaymentMethod("saldo")}
                      className={`flex items-center gap-4 px-4 py-4 rounded-2xl border-2 transition-all text-left ${paymentMethod === "saldo" ? "border-[#ea580c] bg-[#ea580c] text-white" : "border-slate-200 bg-white text-slate-800 hover:border-[#ea580c]/50"}`}
                    >
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${paymentMethod === "saldo" ? "bg-white/20" : "bg-blue-50"}`}>
                        <Wallet className={`w-5 h-5 ${paymentMethod === "saldo" ? "text-white" : "text-[#ea580c]"}`} />
                      </div>
                      <div>
                        <p className="font-black text-sm">Saldo PAUDRONIX</p>
                        <p className={`text-xs ${paymentMethod === "saldo" ? "text-white/60" : "text-slate-400"}`}>Disponible: Q{walletBalance}</p>
                      </div>
                      {paymentMethod === "saldo" && <div className="ml-auto w-5 h-5 rounded-full bg-white/30 flex items-center justify-center"><div className="w-2.5 h-2.5 rounded-full bg-white" /></div>}
                    </button>
                  )}

                  {paypalClientId && (
                    <button
                      onClick={() => setPaymentMethod("paypal")}
                      className={`flex items-center gap-4 px-4 py-4 rounded-2xl border-2 transition-all text-left ${paymentMethod === "paypal" ? "border-[#003087] bg-gradient-to-r from-[#003087] to-[#009cde] text-white shadow-lg shadow-blue-200" : "border-slate-200 bg-white text-slate-800 hover:border-[#003087]/40 hover:shadow-sm"}`}
                    >
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${paymentMethod === "paypal" ? "bg-white" : "bg-[#f5f7fa] border border-slate-100"}`}>
                        <img
                          src="https://www.paypalobjects.com/webstatic/icon/pp258.png"
                          alt="PayPal"
                          className="w-8 h-8 object-contain"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-base font-black tracking-tight italic ${paymentMethod === "paypal" ? "text-white" : "text-[#003087]"}`}>
                          <span>Pay</span><span className={paymentMethod === "paypal" ? "text-[#b3d4f5]" : "text-[#009cde]"}>Pal</span>
                        </p>
                        <p className={`text-xs ${paymentMethod === "paypal" ? "text-white/70" : "text-slate-400"}`}>Tarjeta · Débito · Cuenta PayPal</p>
                      </div>
                      {paymentMethod === "paypal" && <div className="ml-auto w-5 h-5 rounded-full bg-white/30 flex items-center justify-center shrink-0"><div className="w-2.5 h-2.5 rounded-full bg-white" /></div>}
                    </button>
                  )}
                </div>

                <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2.5 flex items-center gap-1.5">
                    <Tag className="w-3 h-3" /> Código de descuento
                  </p>
                  {discountApplied ? (
                    <div className="flex items-center justify-between bg-green-50 border border-green-300 rounded-xl px-3.5 py-2.5">
                      <div>
                        <p className="text-sm font-black text-green-700 font-mono">{discountCode} — {discountApplied.type === "percentage" ? `${discountApplied.value}% OFF` : `Q${discountApplied.value} OFF`}</p>
                        <p className="text-xs text-slate-400 line-through">Q{product.price} original</p>
                        <p className="text-base font-black text-green-700">Ahora Q{finalPrice}</p>
                      </div>
                      <button onClick={removeDiscount} className="p-1.5 rounded-xl text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Input
                        value={discountCode}
                        onChange={e => setDiscountCode(e.target.value.toUpperCase())}
                        placeholder="Ingresa tu código aquí"
                        className="flex-1 rounded-xl h-11 border-slate-300 bg-white font-mono font-bold uppercase text-sm"
                        onKeyDown={e => { if (e.key === "Enter") applyDiscount(); }}
                        maxLength={20}
                      />
                      <Button
                        onClick={applyDiscount}
                        disabled={discountChecking || !discountCode.trim()}
                        variant="outline"
                        className="rounded-xl h-11 font-black text-xs uppercase px-5 shrink-0 border-slate-300"
                      >
                        {discountChecking ? "..." : "Aplicar"}
                      </Button>
                    </div>
                  )}
                </div>

                <Button className="w-full mt-4 h-13 rounded-2xl font-black uppercase text-base bg-slate-900 hover:bg-slate-800" onClick={() => {
                  if (paymentMethod === "whatsapp") {
                    const usdPrice = product.priceUsd || Math.round(product.price / 7.75);
                    const discountNote = discountApplied ? ` (con descuento: Q${finalPrice})` : "";
                    const msg = `Hola! Me interesa comprar:\n\n*${product.name}*\nPrecio: Q${product.price}${discountNote} ($${usdPrice} USD)${product.isMonthly !== false ? '/mes' : ''}\n\nQuiero mas informacion para realizar la compra.`;
                    window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(msg)}`, "_blank");
                    onClose();
                  } else {
                    setStep(2);
                  }
                }}>
                  {paymentMethod === "whatsapp" ? "IR A WHATSAPP" : paymentMethod === "paypal" ? "PAGAR CON PAYPAL" : `PAGAR Q${finalPrice}`}
                </Button>

                {/* ── Reviews Section ── */}
                {reviews.length > 0 && (
                  <div className="mt-6">
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Opiniones de clientes</p>
                      <div className="flex items-center gap-1.5">
                        <div className="flex items-center gap-0.5">
                          {[1,2,3,4,5].map(s => (
                            <Star key={s} className={`w-3 h-3 ${s <= Math.round(reviewsAvg) ? "fill-amber-400 text-amber-400" : "text-slate-200"}`} />
                          ))}
                        </div>
                        <span className="text-xs font-black text-slate-700">{reviewsAvg.toFixed(1)}</span>
                        <span className="text-xs text-slate-400">({reviews.length})</span>
                      </div>
                    </div>
                    <div className="space-y-3">
                      {reviews.slice(0, 4).map(r => (
                        <div key={r.id} className="bg-slate-50 rounded-2xl p-4 border border-slate-100">
                          <div className="flex items-center justify-between mb-1.5">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full bg-gradient-to-br from-orange-400 to-orange-600 flex items-center justify-center shrink-0">
                                <span className="text-[10px] font-black text-white uppercase">{(r.userName || "U").charAt(0)}</span>
                              </div>
                              <span className="text-xs font-black text-slate-800">{r.userName}</span>
                            </div>
                            <div className="flex items-center gap-0.5">
                              {[1,2,3,4,5].map(s => (
                                <Star key={s} className={`w-3 h-3 ${s <= r.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}`} />
                              ))}
                            </div>
                          </div>
                          <p className="text-sm text-slate-600 leading-relaxed">{r.comment}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

        {step === 2 && paymentMethod === "saldo" && (
          <div className="p-6 space-y-4">
            <div className="bg-gradient-to-br from-[#ea580c] to-blue-700 rounded-3xl p-5 text-white shadow-lg mb-2">
              <p className="text-xs font-bold uppercase tracking-widest opacity-80 mb-1">Pago con Saldo</p>
              {discountApplied && <p className="text-xs line-through opacity-60">Q{product.price} (precio original)</p>}
              <p className="text-2xl font-black">Q{finalPrice} <span className="text-sm font-bold ml-1 opacity-80">(${product.priceUsd || Math.round(finalPrice / 7.75)} USD)</span></p>
              <p className="text-xs opacity-80 mt-1">Tu saldo actual: Q{walletBalance}</p>
              <p className="text-xs opacity-80">Saldo despues de la compra: Q{walletBalance - finalPrice}</p>
            </div>
            <div className="space-y-3">
              <div>
                <Label className="font-black uppercase text-xs">Nombre de tu Perfil</Label>
                <Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder={user?.firstName || "Tu nombre"} className="rounded-xl bg-slate-50" />
                <p className="text-[10px] text-slate-400 mt-1">Este nombre aparece en tu perfil y pedido</p>
              </div>
              <div>
                <Label className="font-black uppercase text-xs">Tu WhatsApp <span className="text-slate-400 font-normal normal-case">(opcional)</span></Label>
                <div className="flex items-center gap-2">
                  <span className="bg-slate-100 text-slate-700 font-black text-sm px-4 py-2.5 rounded-xl border border-slate-200">+502</span>
                  <Input value={customerWhatsapp} onChange={(e) => setCustomerWhatsapp(e.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="1234 5678" className="rounded-xl flex-1" maxLength={8} inputMode="numeric" />
                </div>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold text-amber-800 uppercase">Correo y contraseña (Solo para Spotify)</p>
                    <p className="text-[10px] text-amber-600 mt-0.5">Estos campos son opcionales.</p>
                  </div>
                </div>
                <Input value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} placeholder="tucorreo@ejemplo.com" className="rounded-xl bg-white" type="email" />
                <div className="relative">
                  <Input value={customerPassword} onChange={(e) => setCustomerPassword(e.target.value)} placeholder="Contraseña" className="rounded-xl bg-white pr-10" type={showPassword ? "text" : "password"} />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
            <Button
              className="w-full h-12 rounded-xl font-black uppercase bg-[#ea580c] hover:bg-blue-700"
              onClick={handleWalletPurchase}
              disabled={payingWithWallet || walletBalance < product.price}
            >
              <Wallet className="w-4 h-4 mr-2" />
              {payingWithWallet ? "Procesando..." : walletBalance < product.price ? "Saldo Insuficiente" : "Pagar con Saldo"}
            </Button>
          </div>
        )}

        {step === 2 && paymentMethod === "paypal" && paypalClientId && (
          <div>
            <div className="bg-gradient-to-br from-[#003087] to-[#009cde] px-6 pt-7 pb-6 text-white relative overflow-hidden">
              <div className="absolute inset-0 opacity-10" style={{backgroundImage:"radial-gradient(circle at 80% 20%, #ffffff 0%, transparent 60%)"}} />
              <button onClick={() => setStep(1)} className="absolute top-4 left-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 transition-colors flex items-center gap-1.5 text-xs font-bold text-white/70">
                <ChevronLeft className="w-4 h-4" /> Volver
              </button>
              <div className="mt-6">
                <p className="text-[10px] font-bold uppercase tracking-widest text-white/60 mb-1">Pago con PayPal</p>
                <p className="text-4xl font-black tracking-tight">${(product.priceUsd || (finalPrice / 7.75).toFixed(2))} USD</p>
                <p className="text-sm text-white/50 font-bold mt-0.5">Q{finalPrice} · {product.name}</p>
              </div>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className="space-y-3">
                <p className="text-xs font-black uppercase tracking-widest text-slate-700">Tus datos</p>
                <Input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Tu nombre completo"
                  className="rounded-2xl h-12 pl-4 border-slate-200 bg-slate-50 font-medium"
                />
                <div className="flex items-center gap-2">
                  <div className="bg-slate-100 border border-slate-200 rounded-2xl h-12 px-4 flex items-center shrink-0">
                    <span className="font-black text-sm text-slate-600">+502</span>
                  </div>
                  <Input
                    value={customerWhatsapp}
                    onChange={(e) => setCustomerWhatsapp(e.target.value.replace(/\D/g, "").slice(0, 8))}
                    placeholder="Tu WhatsApp (para recibir tu pedido)"
                    className="rounded-2xl h-12 border-slate-200 bg-slate-50 font-medium flex-1"
                    maxLength={8}
                    inputMode="numeric"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  <p className="text-[10px] font-black uppercase tracking-wider text-amber-700">Solo si compraste Spotify — deja en blanco si no es Spotify</p>
                </div>
                <div className="p-4 space-y-2.5">
                  <Input value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} placeholder="Tu correo de Spotify" className="rounded-2xl h-12 bg-white border-amber-200" type="email" />
                  <div className="relative">
                    <Input value={customerPassword} onChange={(e) => setCustomerPassword(e.target.value)} placeholder="Contraseña de Spotify" className="rounded-2xl h-12 bg-white border-amber-200 pr-12" type={showPassword ? "text" : "password"} />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {paypalProcessing ? (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <div className="w-10 h-10 border-4 border-[#003087] border-t-transparent rounded-full animate-spin" />
                  <p className="text-sm font-bold text-slate-600">Redirigiendo a PayPal...</p>
                  <button onClick={() => setPaypalProcessing(false)} className="mt-2 px-4 py-2 text-xs font-bold text-slate-500 border border-slate-300 rounded-xl hover:bg-slate-50">Cancelar</button>
                </div>
              ) : (
                <div className="space-y-3">
                  <button
                    onClick={async () => {
                      setPaypalProcessing(true);
                      try {
                        const rawUsd = product.priceUsd || (finalPrice / 7.75);
                        const usdAmount = Math.max(1.00, Number(rawUsd)).toFixed(2);
                        const res = await fetch("/api/paypal/create-order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: usdAmount, productName: product.name }) });
                        const data = await res.json();
                        if (!data.approvalUrl) throw new Error(data.error || "Error al conectar con PayPal");
                        sessionStorage.setItem("paypal_checkout", JSON.stringify({ productId: product.id, productName: product.name, productImage: product.image || "", price: finalPrice, customerName, customerWhatsapp, customerEmail, customerPassword, orderRef }));
                        window.location.href = data.approvalUrl;
                      } catch (err: any) {
                        toast.error(err.message || "Error al conectar con PayPal");
                        setPaypalProcessing(false);
                      }
                    }}
                    className="w-full py-3.5 rounded-2xl font-black text-white text-sm bg-[#0070ba] hover:bg-[#005ea6] transition-colors flex items-center justify-center gap-2.5"
                  >
                    <img src="https://www.paypalobjects.com/webstatic/icon/pp258.png" alt="" className="w-5 h-5" />
                    Pay with PayPal
                  </button>
                  <button
                    onClick={async () => {
                      setPaypalProcessing(true);
                      try {
                        const rawUsd = product.priceUsd || (finalPrice / 7.75);
                        const usdAmount = Math.max(1.00, Number(rawUsd)).toFixed(2);
                        const res = await fetch("/api/paypal/create-order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: usdAmount, productName: product.name }) });
                        const data = await res.json();
                        if (!data.approvalUrl) throw new Error(data.error || "Error al conectar con PayPal");
                        sessionStorage.setItem("paypal_checkout", JSON.stringify({ productId: product.id, productName: product.name, productImage: product.image || "", price: finalPrice, customerName, customerWhatsapp, customerEmail, customerPassword, orderRef }));
                        window.location.href = data.approvalUrl + "&fundingSource=card";
                      } catch (err: any) {
                        toast.error(err.message || "Error al conectar con PayPal");
                        setPaypalProcessing(false);
                      }
                    }}
                    className="w-full py-3.5 rounded-2xl font-black text-slate-800 text-sm bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-colors flex items-center justify-center gap-2.5"
                  >
                    <CreditCard className="w-5 h-5" />
                    Debit or Credit Card
                  </button>
                  <p className="text-center text-[10px] text-slate-400">Powered by <span className="font-bold text-[#009cde]">PayPal</span></p>
                </div>
              )}
              <p className="text-center text-[10px] text-slate-400">Tu pago es procesado de forma segura por PayPal.</p>
            </div>
          </div>
        )}

        {step === 2 && paymentMethod !== "saldo" && paymentMethod !== "paypal" && (
          <div>
            <div className="bg-gradient-to-br from-slate-900 to-slate-800 px-6 pt-7 pb-6 text-white relative overflow-hidden">
              <div className="absolute inset-0 opacity-10" style={{backgroundImage:"radial-gradient(circle at 20% 80%, #ea580c 0%, transparent 60%)"}} />
              <button onClick={() => setStep(1)} className="absolute top-4 left-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 transition-colors flex items-center gap-1.5 text-xs font-bold text-white/70">
                <ChevronLeft className="w-4 h-4" /> Volver
              </button>
              <div className="mt-6">
                <p className="text-[10px] font-bold uppercase tracking-widest text-white/40 mb-1">Total a pagar</p>
                <p className="text-4xl font-black tracking-tight">Q{finalPrice}</p>
                <p className="text-sm text-white/40 font-bold mt-0.5">${product.priceUsd || Math.round(finalPrice / 7.75)} USD · {product.name}</p>
              </div>
              <div className="mt-4 flex items-center justify-between bg-white/10 rounded-2xl px-4 py-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">Referencia de pago</p>
                  <p className="text-2xl font-black tracking-widest text-white font-mono">{orderRef}</p>
                </div>
                <div className="bg-amber-400 text-amber-900 px-3 py-1 rounded-xl">
                  <p className="text-[9px] font-black uppercase tracking-wider">Incluir en</p>
                  <p className="text-[9px] font-black uppercase">descripción</p>
                </div>
              </div>
            </div>

            <div className="px-6 py-5 space-y-5">
              <div className="rounded-2xl border-2 border-slate-300 overflow-hidden">
                <div className="bg-slate-100 px-4 py-3 border-b-2 border-slate-300 flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-pulse" />
                  <p className="text-xs font-black uppercase tracking-widest text-slate-800">Instrucciones de pago</p>
                </div>
                <div className="p-4">
                  {getPaymentInstructions()}
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-xs font-black uppercase tracking-widest text-slate-700">Tus datos</p>
                <div className="relative">
                  <Input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Tu nombre completo"
                    className="rounded-2xl h-12 pl-4 border-slate-200 bg-slate-50 font-medium"
                  />
                  <p className="text-[10px] text-slate-400 mt-1 ml-1">Este nombre se usará en tu perfil de suscripción</p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="bg-slate-100 border border-slate-200 rounded-2xl h-12 px-4 flex items-center shrink-0">
                    <span className="font-black text-sm text-slate-600">+502</span>
                  </div>
                  <Input
                    value={customerWhatsapp}
                    onChange={(e) => setCustomerWhatsapp(e.target.value.replace(/\D/g, "").slice(0, 8))}
                    placeholder="Tu WhatsApp"
                    className="rounded-2xl h-12 border-slate-200 bg-slate-50 font-medium flex-1"
                    maxLength={8}
                    inputMode="numeric"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  <p className="text-[10px] font-black uppercase tracking-wider text-amber-700">Solo si tu producto es Spotify</p>
                </div>
                <div className="p-4 space-y-2.5">
                  <Input value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} placeholder="tucorreo@ejemplo.com" className="rounded-2xl h-12 bg-white border-amber-200" type="email" />
                  <div className="relative">
                    <Input value={customerPassword} onChange={(e) => setCustomerPassword(e.target.value)} placeholder="Contraseña de Spotify" className="rounded-2xl h-12 bg-white border-amber-200 pr-12" type={showPassword ? "text" : "password"} />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Comprobante de pago</p>
                <Input type="file" onChange={handleFileUpload} className="hidden" id="screenshot-upload" accept="image/*" />
                <Label htmlFor="screenshot-upload" className={`flex items-center gap-4 h-16 rounded-2xl border-2 border-dashed cursor-pointer transition-all px-5 ${screenshotUrl ? "border-green-400 bg-green-50" : "border-slate-200 bg-slate-50 hover:border-slate-400 hover:bg-slate-100"}`}>
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${screenshotUrl ? "bg-green-100" : "bg-white border border-slate-200"}`}>
                    {screenshotUrl ? <CheckCircle2 className="w-5 h-5 text-green-600" /> : <Upload className="w-5 h-5 text-slate-400" />}
                  </div>
                  <div>
                    <p className={`font-black text-sm ${screenshotUrl ? "text-green-700" : "text-slate-600"}`}>
                      {isUploading ? "Subiendo imagen..." : screenshotUrl ? "Comprobante adjunto" : "Subir comprobante"}
                    </p>
                    <p className={`text-xs ${screenshotUrl ? "text-green-500" : "text-slate-400"}`}>
                      {screenshotUrl ? "Listo para enviar" : "JPG, PNG — captura de tu transferencia"}
                    </p>
                  </div>
                </Label>
              </div>

              <Button
                className="w-full h-14 rounded-2xl font-black uppercase text-base bg-slate-900 hover:bg-slate-800 tracking-wide"
                onClick={handleSubmit}
              >
                <CheckCircle2 className="w-5 h-5 mr-2" />
                Confirmar Pago · Q{finalPrice}
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="relative overflow-hidden"
          >
            {/* Animated background */}
            <div className={`absolute inset-0 pointer-events-none ${(credDelivered || processingIsWallet) ? "bg-gradient-to-b from-emerald-50 via-white to-white" : "bg-gradient-to-b from-blue-50 via-white to-white"}`} />

            {/* Floating particles */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              {[...Array(12)].map((_, i) => (
                <motion.div
                  key={i}
                  className={`absolute w-2 h-2 rounded-full opacity-60 ${(credDelivered || processingIsWallet) ? ["bg-emerald-400","bg-amber-400","bg-orange-300","bg-yellow-400"][i%4] : ["bg-blue-400","bg-indigo-400","bg-purple-300","bg-sky-400"][i%4]}`}
                  initial={{ y: 60, x: `${8 + i * 8}%`, opacity: 0, scale: 0 }}
                  animate={{ y: -20, opacity: [0, 0.8, 0], scale: [0, 1.2, 0.6] }}
                  transition={{ delay: 0.3 + i * 0.1, duration: 1.8, ease: "easeOut" }}
                />
              ))}
            </div>

            <div className="relative p-8 space-y-5">
              {/* Icon + title */}
              <div className="text-center space-y-4">
                {/* Animated icon */}
                <div className="relative mx-auto w-28 h-28 flex items-center justify-center">
                  <motion.div
                    className={`absolute inset-0 rounded-full ${(credDelivered || processingIsWallet) ? "bg-emerald-100" : "bg-blue-100"}`}
                    animate={{ scale: [1, 1.12, 1] }}
                    transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
                  />
                  <motion.div
                    className={`absolute inset-2 rounded-full ${(credDelivered || processingIsWallet) ? "bg-emerald-200" : "bg-blue-200"}`}
                    animate={{ scale: [1, 1.08, 1] }}
                    transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut", delay: 0.15 }}
                  />
                  <motion.div
                    className={`relative w-16 h-16 rounded-full flex items-center justify-center shadow-lg ${(credDelivered || processingIsWallet) ? "bg-emerald-500" : "bg-blue-500"}`}
                    initial={{ scale: 0, rotate: -30 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: "spring", stiffness: 260, damping: 20, delay: 0.2 }}
                  >
                    <CheckCircle2 className="w-9 h-9 text-white" />
                  </motion.div>
                  {/* Sparkle dots around icon */}
                  {[0,60,120,180,240,300].map((deg, i) => (
                    <motion.div
                      key={deg}
                      className={`absolute w-2 h-2 rounded-full ${(credDelivered || processingIsWallet) ? "bg-amber-400" : "bg-indigo-400"}`}
                      style={{ transformOrigin: "50% 50%", left: "50%", top: "50%", marginLeft: -4, marginTop: -4 }}
                      initial={{ scale: 0, x: 0, y: 0 }}
                      animate={{
                        scale: [0, 1.2, 0],
                        x: Math.cos((deg * Math.PI) / 180) * 52,
                        y: Math.sin((deg * Math.PI) / 180) * 52,
                      }}
                      transition={{ delay: 0.5 + i * 0.06, duration: 0.7, ease: "easeOut" }}
                    />
                  ))}
                </div>

                {/* Text */}
                <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}>
                  {credDelivered ? (
                    <>
                      <div className="inline-flex items-center gap-2 bg-emerald-100 text-emerald-700 text-xs font-black uppercase tracking-widest px-3 py-1.5 rounded-full mb-3">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Entrega inmediata
                      </div>
                      <h2 className="text-3xl font-black text-slate-900 tracking-tight leading-tight">¡Compra exitosa!</h2>
                      <p className="text-slate-600 font-medium mt-2 leading-relaxed">
                        Tus credenciales ya están disponibles. Encuéntralas en tu perfil en la sección <strong className="text-slate-800">Mis Suscripciones</strong>.
                      </p>
                    </>
                  ) : processingIsWallet ? (
                    <>
                      <div className="inline-flex items-center gap-2 bg-emerald-100 text-emerald-700 text-xs font-black uppercase tracking-widest px-3 py-1.5 rounded-full mb-3">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Pago con saldo
                      </div>
                      <h2 className="text-3xl font-black text-slate-900 tracking-tight leading-tight">¡Compra exitosa!</h2>
                      <p className="text-slate-600 font-medium mt-2 leading-relaxed">
                        Tu saldo fue descontado exitosamente. Tus credenciales serán asignadas muy pronto y aparecerán en <strong className="text-slate-800">Mis Suscripciones</strong>.
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="inline-flex items-center gap-2 bg-blue-100 text-blue-700 text-xs font-black uppercase tracking-widest px-3 py-1.5 rounded-full mb-3">
                        <Clock className="w-3.5 h-3.5" /> En revisión
                      </div>
                      <h2 className="text-3xl font-black text-slate-900 tracking-tight leading-tight">¡Pedido recibido!</h2>
                      <p className="text-slate-600 font-medium mt-2 leading-relaxed">
                        Tu pedido está siendo revisado por nuestro equipo. En breve recibirás tus credenciales. Puedes ver el estado en tu perfil.
                      </p>
                    </>
                  )}
                </motion.div>
              </div>

              {/* Credentials card (instant delivery) */}
              {credDelivered && deliveredCredInfo && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.7 }}
                  className="rounded-2xl overflow-hidden border border-emerald-200 shadow-sm"
                >
                  <div className="bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-3 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-white" />
                    <p className="text-xs font-black uppercase tracking-widest text-white">Tus credenciales</p>
                  </div>
                  <div className="bg-white px-5 py-4 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center shrink-0">
                        <span className="text-lg">📧</span>
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase text-slate-400 tracking-wide">Correo</p>
                        <p className="text-sm font-mono font-bold text-slate-900">{deliveredCredInfo.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-orange-50 flex items-center justify-center shrink-0">
                        <span className="text-lg">🔑</span>
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase text-slate-400 tracking-wide">Contraseña</p>
                        <p className="text-sm font-mono font-bold text-slate-900">{deliveredCredInfo.password}</p>
                      </div>
                    </div>
                    {deliveredCredInfo.instructions && (
                      <div className="flex items-start gap-3">
                        <div className="w-8 h-8 rounded-lg bg-purple-50 flex items-center justify-center shrink-0 mt-0.5">
                          <span className="text-lg">📋</span>
                        </div>
                        <div>
                          <p className="text-[10px] font-black uppercase text-slate-400 tracking-wide">Instrucciones</p>
                          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{deliveredCredInfo.instructions}</p>
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {/* Info card (pending — only for non-wallet non-instant) */}
              {!credDelivered && !processingIsWallet && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.7 }}
                  className="rounded-2xl bg-blue-50 border border-blue-100 p-4 flex items-start gap-3"
                >
                  <div className="w-8 h-8 rounded-xl bg-blue-100 flex items-center justify-center shrink-0 mt-0.5">
                    <User className="w-4 h-4 text-blue-600" />
                  </div>
                  <div>
                    <p className="text-sm font-black text-blue-800">Seguimiento en tu perfil</p>
                    <p className="text-xs text-blue-600 mt-0.5 leading-relaxed">Ve a <strong>Mis Suscripciones</strong> para ver el estado actualizado de tu pedido en tiempo real.</p>
                  </div>
                </motion.div>
              )}

              {/* Info card (wallet success without auto-credentials) */}
              {!credDelivered && processingIsWallet && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.7 }}
                  className="rounded-2xl bg-emerald-50 border border-emerald-100 p-4 flex items-start gap-3"
                >
                  <div className="w-8 h-8 rounded-xl bg-emerald-100 flex items-center justify-center shrink-0 mt-0.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div>
                    <p className="text-sm font-black text-emerald-800">Saldo descontado exitosamente</p>
                    <p className="text-xs text-emerald-600 mt-0.5 leading-relaxed">Tu acceso será asignado muy pronto y aparecerá en <strong>Mis Suscripciones</strong>.</p>
                  </div>
                </motion.div>
              )}

              {/* Action buttons */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.9 }}
                className="flex flex-col gap-2 pt-1"
              >
                <Button
                  className="w-full h-13 rounded-2xl font-black uppercase text-sm shadow-lg"
                  style={{ background: (credDelivered || processingIsWallet) ? "linear-gradient(135deg, #10b981, #059669)" : "linear-gradient(135deg, #3b82f6, #2563eb)", height: "52px" }}
                  onClick={() => { onClose(); window.location.href = "/perfil"; }}
                >
                  <User className="w-4 h-4 mr-2" />
                  {credDelivered ? "Ver mis credenciales" : processingIsWallet ? "Ver mis suscripciones" : "Ver estado del pedido"}
                </Button>
                <Button variant="ghost" className="w-full h-10 rounded-2xl font-bold text-slate-500 hover:bg-slate-100" onClick={onClose}>
                  Continuar comprando
                </Button>
              </motion.div>
            </div>
          </motion.div>
        )}
        </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
