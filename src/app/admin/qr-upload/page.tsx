

"use client";

import { useState, useEffect, ChangeEvent } from 'react';
import Image from 'next/image';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from '@/components/ui/skeleton';
import { db } from '@/lib/firebase';
import { doc, getDoc, setDoc, Timestamp, collection, addDoc, query, orderBy, onSnapshot } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { ArrowLeft, User, Calendar, Copy } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import type { QrCodeUpdateLog, QrCodeConfig } from '@/lib/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import RechargeAmountsForm from '@/components/admin/recharge-amounts-form';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import NetworkSettingsForm from '@/components/admin/network-settings-form';


const QR_CONFIG_NEQUI_DOC_ID = 'qrCode';
const QR_CONFIG_USDT_DOC_ID = 'qrCodeUsdt';
const DEFAULT_QR_URL = "https://placehold.co/300x300.png";

interface QrUpdateInfo {
    userId: string;
    phoneNumber: string;
    timestamp: Date;
    address?: string;
}

const QrUploadPage = () => {
    const [qrConfigs, setQrConfigs] = useState<{ nequi: QrCodeConfig | null, usdt: QrCodeConfig | null }>({ nequi: null, usdt: null });
    const [newQrDataUrl, setNewQrDataUrl] = useState<string | null>(null);
    const [newUsdtAddress, setNewUsdtAddress] = useState('');
    const [history, setHistory] = useState<QrCodeUpdateLog[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const { toast } = useToast();
    const router = useRouter();
    const { user: adminUser } = useAuth();
    const [activeTab, setActiveTab] = useState("nequi");


    useEffect(() => {
        if (adminUser && adminUser.role !== 'superadmin') {
            router.push('/admin');
        }
    }, [adminUser, router]);

    useEffect(() => {
        const fetchQrConfigs = async () => {
            setIsLoading(true);
            try {
                const nequiDocRef = doc(db, 'config', QR_CONFIG_NEQUI_DOC_ID);
                const usdtDocRef = doc(db, 'config', QR_CONFIG_USDT_DOC_ID);
                
                const [nequiDocSnap, usdtDocSnap] = await Promise.all([
                    getDoc(nequiDocRef),
                    getDoc(usdtDocRef)
                ]);

                const nequiConfig = nequiDocSnap.exists() ? nequiDocSnap.data() as QrCodeConfig : null;
                const usdtConfig = usdtDocSnap.exists() ? usdtDocSnap.data() as QrCodeConfig : null;
                
                setQrConfigs({ nequi: nequiConfig, usdt: usdtConfig });

            } catch (error) {
                console.error("Error fetching QR codes:", error);
            } finally {
                setIsLoading(false);
            }
        };

        fetchQrConfigs();

        const historyQuery = query(collection(db, "qrCodeHistory"), orderBy("timestamp", "desc"));
        const unsubscribe = onSnapshot(historyQuery, (snapshot) => {
            const historyData = snapshot.docs.map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    ...data,
                    timestamp: (data.timestamp as Timestamp).toDate(),
                } as QrCodeUpdateLog
            });
            setHistory(historyData);
        });

        return () => unsubscribe();
    }, []);

    const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            toast({
                variant: "destructive",
                title: "Archivo inválido",
                description: "Por favor, selecciona un archivo de imagen.",
            });
            return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
            const dataUrl = reader.result as string;
            setNewQrDataUrl(dataUrl);
        };
        reader.readAsDataURL(file);
    };
    
    const handleCopy = (text: string | undefined) => {
        if (!text) return;
        navigator.clipboard.writeText(text);
        toast({ title: "Copiado", description: "La dirección ha sido copiada." });
    };

    const handleSave = async (method: 'Nequi' | 'USDT') => {
        if (!newQrDataUrl || !adminUser) return;
        setIsSaving(true);
        const timestamp = Timestamp.now();
        try {
            const updateInfoPayload = {
                userId: adminUser.id,
                phoneNumber: adminUser.phoneNumber,
            };

            const docId = method === 'Nequi' ? QR_CONFIG_NEQUI_DOC_ID : QR_CONFIG_USDT_DOC_ID;

            const historyLog = {
                url: newQrDataUrl,
                updatedBy: updateInfoPayload,
                timestamp: timestamp,
                method: method,
                ...(method === 'USDT' && { address: newUsdtAddress })
            };
            await addDoc(collection(db, 'qrCodeHistory'), historyLog);

            const docRef = doc(db, 'config', docId);
            const updateData: QrCodeConfig = {
                url: newQrDataUrl,
                updatedBy: {
                    ...updateInfoPayload,
                    timestamp: timestamp
                },
                ...(method === 'USDT' && { address: newUsdtAddress })
            };
            await setDoc(docRef, updateData, { merge: true });

            setQrConfigs(prev => ({
                ...prev,
                [method.toLowerCase()]: updateData
            }));

            setNewQrDataUrl(null);
            if(method === 'USDT') setNewUsdtAddress('');

            toast({ title: "Imagen Guardada", description: `El código QR para ${method} ha sido guardado.` });
        } catch (error) {
            console.error(`Error saving ${method} QR code:`, error);
            toast({ variant: "destructive", title: "Error", description: `No se pudo guardar el nuevo código QR para ${method}.` });
        } finally {
            setIsSaving(false);
        }
    }
    
    const renderConfigCard = (method: 'nequi' | 'usdt') => {
        const config = qrConfigs[method];
        const lastUpdateInfo = config?.updatedBy ? {
            ...config.updatedBy,
            timestamp: config.updatedBy.timestamp.toDate(),
            address: config.address,
        } : null;
        
        return (
             <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start mt-6">
                <div className="space-y-8">
                    <Card>
                        <CardHeader>
                            <CardTitle>Cambiar QR de {method === 'nequi' ? 'Nequi' : 'USDT'}</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="space-y-2">
                                <Label htmlFor={`qr-upload-${method}`}>Subir nueva imagen QR</Label>
                                <Input id={`qr-upload-${method}`} type="file" accept="image/*" onChange={handleFileChange} disabled={isSaving} />
                            </div>
                            {method === 'usdt' && (
                                <div className="space-y-2">
                                    <Label htmlFor="usdt-address">Dirección de Billetera USDT</Label>
                                    <Input id="usdt-address" value={newUsdtAddress} onChange={e => setNewUsdtAddress(e.target.value)} placeholder="T..." disabled={isSaving}/>
                                </div>
                            )}
                            
                            {newQrDataUrl && (
                                <Card className="border-primary">
                                    <CardHeader>
                                        <CardTitle>Vista Previa del Nuevo QR</CardTitle>
                                    </CardHeader>
                                    <CardContent className="flex flex-col items-center gap-4">
                                        <Image
                                            src={newQrDataUrl}
                                            width={250}
                                            height={250}
                                            alt="Vista previa del nuevo código QR"
                                            className="rounded-lg"
                                            data-ai-hint="qr code"
                                        />
                                        <Button onClick={() => handleSave(method === 'nequi' ? 'Nequi' : 'USDT')} disabled={isSaving || !adminUser}>
                                            {isSaving ? "Guardando..." : `Guardar QR de ${method === 'nequi' ? 'Nequi' : 'USDT'}`}
                                        </Button>
                                    </CardContent>
                                </Card>
                            )}
                        </CardContent>
                    </Card>
                </div>
                 <Card>
                    <CardHeader>
                        <CardTitle>QR Actual para {method === 'nequi' ? 'Nequi' : 'USDT'}</CardTitle>
                    </CardHeader>
                    <CardContent className="flex flex-col items-center justify-center bg-muted/50 rounded-lg p-4">
                        {isLoading ? (
                            <Skeleton className="h-[250px] w-[250px]" />
                        ) : (
                            <Image
                                src={config?.url || DEFAULT_QR_URL}
                                width={250}
                                height={250}
                                alt="Vista previa del código QR actual"
                                className="rounded-lg"
                                data-ai-hint="qr code"
                                key={config?.url}
                            />
                        )}
                        {lastUpdateInfo && (
                             <div className="mt-4 text-sm text-muted-foreground border-t w-full pt-4 space-y-2">
                                 <h5 className="font-semibold text-center text-foreground">Última Actualización</h5>
                                 {method === 'usdt' && lastUpdateInfo.address && (
                                     <div className="flex items-center gap-2 font-mono text-xs break-all">
                                         <span>{lastUpdateInfo.address}</span>
                                          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleCopy(lastUpdateInfo.address)}><Copy className="h-3 w-3" /></Button>
                                     </div>
                                 )}
                                 <div className="flex items-center gap-2">
                                     <User className="h-4 w-4" />
                                     <span>Admin: {lastUpdateInfo.phoneNumber}</span>
                                 </div>
                                 <div className="flex items-center gap-2">
                                     <Calendar className="h-4 w-4" />
                                     <span>Fecha: {lastUpdateInfo.timestamp.toLocaleString('es-CO')}</span>
                                 </div>
                             </div>
                        )}
                    </CardContent>
                </Card>
            </div>
        )
    }

    return (
        <main className="flex min-h-screen flex-col items-center bg-background p-4 pt-12">
            <div className="w-full max-w-6xl space-y-8">
                <div className="flex justify-between items-center">
                    <CardTitle>Configuración de Recargas</CardTitle>
                    <Button variant="outline" onClick={() => router.push('/admin')}>
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        Volver
                    </Button>
                </div>
                
                <RechargeAmountsForm />
                <NetworkSettingsForm />

                <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                    <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="nequi">Nequi</TabsTrigger>
                        <TabsTrigger value="usdt">USDT</TabsTrigger>
                    </TabsList>
                    <TabsContent value="nequi">
                        {renderConfigCard('nequi')}
                    </TabsContent>
                    <TabsContent value="usdt">
                        {renderConfigCard('usdt')}
                    </TabsContent>
                </Tabs>

                <Card className="lg:col-span-2">
                    <CardHeader>
                        <CardTitle>Historial de Cambios de QR</CardTitle>
                    </CardHeader>
                    <CardContent>
                         <div className="border rounded-lg max-h-[60vh] overflow-y-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Admin</TableHead>
                                        <TableHead>Método</TableHead>
                                        <TableHead>Imagen</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {history.length > 0 ? (
                                        history.map((log) => (
                                            <TableRow key={log.id}>
                                                <TableCell className="text-xs">{log.timestamp.toLocaleString('es-CO')}</TableCell>
                                                <TableCell className="text-xs">{log.updatedBy.phoneNumber}</TableCell>
                                                <TableCell className="text-xs">{log.method}</TableCell>
                                                <TableCell>
                                                    <Image src={log.url} alt="QR Histórico" width={40} height={40} className="rounded-md" />
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        <TableRow>
                                            <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                                                No hay historial de cambios.
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </main>
    );
}

export default QrUploadPage;


    
