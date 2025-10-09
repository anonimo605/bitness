

"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import type { WithdrawalRequest, Transaction, WithdrawalSettings } from "@/lib/types";
import Link from "next/link";
import { db } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp, query, where, onSnapshot, Timestamp, doc, getDoc, updateDoc, runTransaction } from "firebase/firestore";
import { createTransaction } from "@/services/transactionService";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form";
import { Alert, AlertTitle, AlertDescription as AlertDescriptionComponent } from "@/components/ui/alert";
import { Info, AlertCircle, UserCog, Clock, ShoppingCart, ShieldCheck, ShieldAlert, CalendarDays, Landmark } from "lucide-react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

const getStatusVariant = (status: "approved" | "pending" | "rejected") => {
    switch (status) {
        case "approved": return "default";
        case "pending": return "secondary";
        case "rejected": return "destructive";
        default: return "outline";
    }
};

const defaultSettings: WithdrawalSettings = {
    minWithdrawal: 10000,
    dailyLimit: 1,
    withdrawalFeePercentage: 8,
    withdrawalStartTime: 10,
    withdrawalEndTime: 15,
    allowedWithdrawalDays: [1, 2, 3, 4, 5],
};

const dayLabels = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const COP_TO_USD_RATE = 3800;


const WithdrawalSection = () => {
    const { user, purchasedTechnologyPlatforms } = useAuth();
    const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
    const [isWithinWithdrawalWindow, setIsWithinWithdrawalWindow] = useState(false);
    const [isAllowedDay, setIsAllowedDay] = useState(false);
    const [settings, setSettings] = useState(defaultSettings);
    const [withdrawalsToday, setWithdrawalsToday] = useState(0);
    const { toast } = useToast();

    const formSchema = z.object({
        amount: z.coerce
            .number()
            .positive("El monto debe ser mayor que cero.")
            .min(settings.minWithdrawal, `El retiro mínimo es de ${new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(settings.minWithdrawal)}.`),
        method: z.enum(['Nequi', 'USDT (BEP20)', 'USDT (TRC20)'], {
            required_error: "Debes seleccionar un método de retiro."
        }),
    });

    const form = useForm<z.infer<typeof formSchema>>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            amount: settings.minWithdrawal,
            method: 'Nequi',
        },
    });
     
    useEffect(() => {
        form.reset({ amount: settings.minWithdrawal, method: 'Nequi' });
    }, [settings.minWithdrawal, form]);


    const amountValue = form.watch('amount');
    const withdrawalMethod = form.watch('method');
    const withdrawalFee = Math.floor((amountValue || 0) * (settings.withdrawalFeePercentage / 100));
    const amountToReceive = (amountValue || 0) - withdrawalFee;
    const hasPurchasedItems = purchasedTechnologyPlatforms.length > 0;
    const hasReachedDailyLimit = withdrawalsToday >= settings.dailyLimit;

    const isNequiConfigured = !!user?.withdrawalInfo?.nequiAccount && !!user?.withdrawalInfo?.fullName && !!user?.withdrawalInfo?.idNumber;
    const isUsdtBep20Configured = !!user?.withdrawalInfo?.usdtAddressBep20;
    const isUsdtTrc20Configured = !!user?.withdrawalInfo?.usdtAddressTrc20;

    let isSelectedMethodConfigured = false;
    if (withdrawalMethod === 'Nequi') {
        isSelectedMethodConfigured = isNequiConfigured;
    } else if (withdrawalMethod === 'USDT (BEP20)') {
        isSelectedMethodConfigured = isUsdtBep20Configured;
    } else if (withdrawalMethod === 'USDT (TRC20)') {
        isSelectedMethodConfigured = isUsdtTrc20Configured;
    }


    useEffect(() => {
        const fetchSettings = async () => {
            const configDocRef = doc(db, "config", "withdrawals");
            const docSnap = await getDoc(configDocRef);
            if (docSnap.exists()) {
                 const newSettings: WithdrawalSettings = { ...defaultSettings, ...docSnap.data() };
                 setSettings(newSettings);
                 checkWithdrawalWindow(newSettings);
            } else {
                 checkWithdrawalWindow(defaultSettings);
            }
        };

        const checkWithdrawalWindow = (currentSettings: WithdrawalSettings) => {
            const now = new Date();
            const currentHour = now.getHours();
            const currentDay = now.getDay(); // 0 for Sunday, 1 for Monday, etc.
            const isTimeOk = currentHour >= currentSettings.withdrawalStartTime && currentHour < currentSettings.withdrawalEndTime;
            const isDayOk = currentSettings.allowedWithdrawalDays.includes(currentDay);
            setIsWithinWithdrawalWindow(isTimeOk);
            setIsAllowedDay(isDayOk);
        };

        fetchSettings();
        const intervalId = setInterval(() => fetchSettings(), 60000); // Re-check every minute

        return () => clearInterval(intervalId);
    }, []);

    useEffect(() => {
        if (!user) return;

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const q = query(
            collection(db, "withdrawalRequests"),
            where("userId", "==", user.id)
        );

        const unsubscribe = onSnapshot(q, (querySnapshot) => {
            const userWithdrawals: WithdrawalRequest[] = [];
             querySnapshot.forEach((doc) => {
                const data = doc.data();
                if (data.requestedAt) { // Check if requestedAt is not null
                    userWithdrawals.push({
                        ...data,
                        id: doc.id,
                        requestedAt: (data.requestedAt as Timestamp).toDate(),
                    } as WithdrawalRequest);
                }
            });
            
            const sortedWithdrawals = userWithdrawals.sort((a, b) => b.requestedAt.getTime() - a.requestedAt.getTime());
            setWithdrawals(sortedWithdrawals);

            const todayCount = userWithdrawals.filter(w => new Date(w.requestedAt) >= today && (w.status === 'pending' || w.status === 'approved')).length;
            setWithdrawalsToday(todayCount);
        });

        return () => unsubscribe();
    }, [user]);

    const onSubmit = async (values: z.infer<typeof formSchema>) => {
        if (!user || !user.withdrawalInfo) {
            toast({ variant: "destructive", title: "Error", description: "Falta información de retiro." });
            return;
        }

        if (!isSelectedMethodConfigured) {
             toast({ variant: "destructive", title: "Método no configurado", description: "Completa tu información para este método de retiro para poder continuar." });
            return;
        }


        if (user.balance < values.amount) {
            toast({ variant: "destructive", title: "Saldo insuficiente." });
            return;
        }

        if(hasReachedDailyLimit) {
            toast({ variant: "destructive", title: "Límite alcanzado", description: `Ya has alcanzado el límite de ${settings.dailyLimit} retiro(s) por día.` });
            return;
        }
        
        const accountInfo = {
            nequiAccount: user.withdrawalInfo.nequiAccount ?? null,
            fullName: user.withdrawalInfo.fullName ?? null,
            idNumber: user.withdrawalInfo.idNumber ?? null,
            usdtAddressBep20: user.withdrawalInfo.usdtAddressBep20 ?? null,
            usdtAddressTrc20: user.withdrawalInfo.usdtAddressTrc20 ?? null,
        };

        const newRequest: Omit<WithdrawalRequest, 'id' | 'requestedAt'> = {
            userId: user.id,
            userPhone: user.phoneNumber,
            amount: values.amount,
            method: values.method,
            accountInfo,
            status: 'pending',
        };

        const newTransaction: Omit<Transaction, 'id'> = {
            userId: user.id,
            type: 'debit',
            amount: values.amount,
            description: `Solicitud de retiro a ${values.method}`,
            date: new Date(),
        };

        try {
            await addDoc(collection(db, "withdrawalRequests"), {
                ...newRequest,
                requestedAt: serverTimestamp()
            });

            const userDocRef = doc(db, "users", user.id);
            await runTransaction(db, async (transactionRunner) => {
                const userDoc = await transactionRunner.get(userDocRef);
                if (!userDoc.exists()) {
                    throw "El usuario no existe.";
                }

                const newBalance = userDoc.data().balance - values.amount;
                if (newBalance < 0) {
                    throw "Saldo insuficiente.";
                }

                await createTransaction(newTransaction);
                
                transactionRunner.update(userDocRef, { 
                    balance: newBalance,
                    version: (userDoc.data().version || 0) + 1
                });
            });
            
            toast({ title: "Solicitud de retiro enviada." });
            form.reset();
        } catch (error) {
            console.error("Error creating withdrawal request:", error);
            toast({ variant: "destructive", title: "Error", description: "No se pudo enviar la solicitud de retiro." });
        }
    };

    const canWithdraw = user?.withdrawalInfo && hasPurchasedItems && isWithinWithdrawalWindow && !hasReachedDailyLimit && isAllowedDay && isSelectedMethodConfigured;
    const allowedDaysString = settings.allowedWithdrawalDays.map(d => dayLabels[d]).join(', ');


    return (
        <Card>
            <CardHeader>
                <CardTitle>Retirar Saldo</CardTitle>
                <CardDescription>Solicita un retiro de tu saldo. Se aplicará una comisión del {settings.withdrawalFeePercentage}% sobre el monto retirado.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
                 {(!user?.withdrawalInfo || (!isNequiConfigured && !isUsdtBep20Configured && !isUsdtTrc20Configured)) ? (
                    <Alert variant="destructive">
                        <AlertCircle className="h-4 w-4" />
                        <AlertTitle>Falta Información de Retiro</AlertTitle>
                        <AlertDescriptionComponent>
                            Debes configurar al menos un método de retiro antes de poder solicitar un pago.
                            <Button asChild variant="link" className="p-0 h-auto ml-1">
                                <Link href="/dashboard/cuenta-retiro">Haz clic aquí para configurarla.</Link>
                            </Button>
                        </AlertDescriptionComponent>
                    </Alert>
                ) : (
                    <Card className="bg-muted/50">
                        <CardHeader>
                            <div className="flex justify-between items-center">
                                <CardTitle className="text-lg">Tus Cuentas de Retiro</CardTitle>
                                <Button asChild variant="outline" size="sm">
                                    <Link href="/dashboard/cuenta-retiro">
                                        <UserCog className="mr-2 h-4 w-4" />
                                        Editar
                                    </Link>
                                </Button>
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4 text-sm">
                           {isNequiConfigured && (
                                <div>
                                    <p className="font-semibold text-primary">Nequi</p>
                                    <p className="font-mono">{user.withdrawalInfo.nequiAccount} - {user.withdrawalInfo.fullName}</p>
                                </div>
                           )}
                           {isUsdtBep20Configured && (
                                <div>
                                    <p className="font-semibold text-primary">Billetera USDT (BEP20)</p>
                                    <p className="font-mono break-all">{user.withdrawalInfo.usdtAddressBep20}</p>
                                </div>
                           )}
                           {isUsdtTrc20Configured && (
                                <div>
                                    <p className="font-semibold text-primary">Billetera USDT (TRC20)</p>
                                    <p className="font-mono break-all">{user.withdrawalInfo.usdtAddressTrc20}</p>
                                </div>
                           )}
                        </CardContent>
                    </Card>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-4">
                     <Alert variant={hasPurchasedItems ? "default" : "destructive"} className="border-l-4">
                        {hasPurchasedItems ? <ShoppingCart className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />}
                        <AlertTitle>{hasPurchasedItems ? "Requisito cumplido" : "Requisito pendiente"}</AlertTitle>
                        <AlertDescriptionComponent>
                            {hasPurchasedItems ? "Ya has comprado tecnologías." : "Debes invertir en al menos una tecnología para poder retirar."}
                        </AlertDescriptionComponent>
                    </Alert>

                     <Alert variant={!hasReachedDailyLimit ? "default" : "destructive"} className="border-l-4">
                        {!hasReachedDailyLimit ? <ShieldCheck className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
                        <AlertTitle>{!hasReachedDailyLimit ? "Límite disponible" : "Límite alcanzado"}</AlertTitle>
                        <AlertDescriptionComponent>
                             {`Retiros hoy: ${withdrawalsToday}/${settings.dailyLimit}.`}
                        </AlertDescriptionComponent>
                    </Alert>
                </div>
                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                     <Alert variant={isAllowedDay ? "default" : "destructive"} className="border-l-4">
                        <CalendarDays className="h-4 w-4" />
                        <AlertTitle>{isAllowedDay ? "Día habilitado" : "Día no habilitado"}</AlertTitle>
                        <AlertDescriptionComponent>
                           {isAllowedDay ? "Hoy es un día permitido para retiros." : `Días permitidos: ${allowedDaysString}.`}
                        </AlertDescriptionComponent>
                    </Alert>
                     <Alert variant={isWithinWithdrawalWindow ? "default" : "destructive"} className="border-l-4">
                         <Clock className="h-4 w-4" />
                        <AlertTitle>{isWithinWithdrawalWindow ? "En horario" : "Fuera de horario"}</AlertTitle>
                        <AlertDescriptionComponent>
                           {isWithinWithdrawalWindow ? "El sistema de retiros está disponible." : `Disponible de ${settings.withdrawalStartTime}:00 a ${settings.withdrawalEndTime}:00.`}
                        </AlertDescriptionComponent>
                    </Alert>
                 </div>

                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="p-4 border rounded-lg space-y-4">
                        <h3 className="font-semibold">Nueva solicitud de retiro</h3>
                        <FormField
                            control={form.control}
                            name="method"
                            render={({ field }) => (
                                <FormItem className="space-y-3">
                                <FormLabel>Método de Retiro</FormLabel>
                                <FormControl>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                        <Button 
                                            type="button"
                                            variant={field.value === 'Nequi' ? 'default' : 'outline'}
                                            className="h-16 text-md flex-col gap-1"
                                            onClick={() => field.onChange('Nequi')}
                                            disabled={!isNequiConfigured}
                                        >
                                            Nequi
                                        </Button>
                                        <Button
                                            type="button"
                                            variant={field.value === 'USDT (BEP20)' ? 'default' : 'outline'}
                                            className="h-16 text-md flex-col gap-1"
                                            onClick={() => field.onChange('USDT (BEP20)')}
                                            disabled={!isUsdtBep20Configured}
                                        >
                                            USDT (BEP20)
                                        </Button>
                                        <Button
                                            type="button"
                                            variant={field.value === 'USDT (TRC20)' ? 'default' : 'outline'}
                                            className="h-16 text-md flex-col gap-1"
                                            onClick={() => field.onChange('USDT (TRC20)')}
                                            disabled={!isUsdtTrc20Configured}
                                        >
                                            USDT (TRC20)
                                        </Button>
                                    </div>
                                </FormControl>
                                {!isSelectedMethodConfigured && withdrawalMethod && (
                                     <FormDescription className="text-destructive">
                                        No has configurado una cuenta para este método. 
                                        <Link href="/dashboard/cuenta-retiro" className="underline font-bold ml-1">Configurar ahora</Link>
                                    </FormDescription>
                                )}
                                <FormMessage />
                                </FormItem>
                            )}
                        />

                         <FormField control={form.control} name="amount" render={({ field }) => (
                            <FormItem className="flex-grow">
                                <FormLabel>Monto a retirar (COP)</FormLabel>
                                <FormControl>
                                    <Input 
                                        type="number" 
                                        placeholder={settings.minWithdrawal.toString()} 
                                        {...field} 
                                        disabled={!canWithdraw || !user} 
                                    />
                                </FormControl>
                                {amountValue > 0 && (
                                    <FormDescription>
                                        (USDT {(amountValue / COP_TO_USD_RATE).toLocaleString('en-US', { style: 'currency', currency: 'USD' })})
                                    </FormDescription>
                                )}
                                <FormMessage />
                            </FormItem>
                        )} />
                        
                        <div className="p-3 border rounded-lg bg-background text-sm space-y-1">
                            <div className="flex justify-between">
                                <span className="text-muted-foreground">Comisión ({settings.withdrawalFeePercentage}%):</span>
                                <span className="font-medium">
                                    - {new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(withdrawalFee)}
                                </span>
                            </div>
                            <div className="flex justify-between font-bold text-base border-t pt-2 mt-2">
                                <span>Total a recibir (COP):</span>
                                <span className="text-primary">
                                    {new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(amountToReceive)}
                                </span>
                            </div>
                            {withdrawalMethod.startsWith('USDT') && (
                                 <div className="flex justify-between font-bold text-base">
                                    <span>Total a recibir (USDT):</span>
                                    <span className="text-primary">
                                        (USDT {(amountToReceive / COP_TO_USD_RATE).toLocaleString('en-US', { style: 'currency', currency: 'USD' })})
                                    </span>
                                </div>
                            )}
                        </div>

                        <Alert>
                            <Info className="h-4 w-4" />
                            <AlertTitle>Importante</AlertTitle>
                            <AlertDescriptionComponent>
                                El monto total solicitado se descontará de tu saldo. Recibirás el monto neto (menos la comisión) en la cuenta que seleccionaste.
                            </AlertDescriptionComponent>
                        </Alert>
                        <Button type="submit" className="w-full sm:w-auto" disabled={form.formState.isSubmitting || !canWithdraw || !user || !withdrawalMethod}>
                           {form.formState.isSubmitting ? "Procesando..." : "Solicitar Retiro"}
                        </Button>
                    </form>
                </Form>

                <div className="overflow-x-auto">
                    <h3 className="font-semibold mb-4">Historial de Retiros</h3>
                    <div className="border rounded-lg">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Fecha</TableHead>
                                    <TableHead>Monto</TableHead>
                                    <TableHead>Método</TableHead>
                                    <TableHead>Cuenta</TableHead>
                                    <TableHead className="text-right">Estado</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {withdrawals.length > 0 ? (
                                    withdrawals.map(w => {
                                        let accountIdentifier = '';
                                        if (w.method === 'Nequi') {
                                            accountIdentifier = w.accountInfo.nequiAccount || '';
                                        } else if (w.method === 'USDT (BEP20)') {
                                            accountIdentifier = w.accountInfo.usdtAddressBep20 || '';
                                        } else if (w.method === 'USDT (TRC20)') {
                                            accountIdentifier = w.accountInfo.usdtAddressTrc20 || '';
                                        }
                                        return (
                                            <TableRow key={w.id}>
                                                <TableCell>{new Date(w.requestedAt).toLocaleDateString('es-CO')}</TableCell>
                                                <TableCell>{new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(w.amount)}</TableCell>
                                                <TableCell><Badge variant="outline">{w.method}</Badge></TableCell>
                                                <TableCell className="font-mono text-xs">{accountIdentifier}</TableCell>
                                                <TableCell className="text-right">
                                                    <Badge variant={getStatusVariant(w.status)}>{w.status}</Badge>
                                                </TableCell>
                                            </TableRow>
                                        )
                                    })
                                ) : (
                                     <TableRow>
                                        <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                                            No tienes un historial de retiros.
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
};
export default WithdrawalSection;
