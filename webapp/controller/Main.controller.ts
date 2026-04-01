import Controller from "sap/ui/core/mvc/Controller";
import JSONModel from "sap/ui/model/json/JSONModel";
import ODataModel from "sap/ui/model/odata/v2/ODataModel";
import Filter from "sap/ui/model/Filter";
import FilterOperator from "sap/ui/model/FilterOperator";
import BusyIndicator from "sap/ui/core/BusyIndicator";
import UIComponent from "sap/ui/core/UIComponent";
import MessageBox from "sap/m/MessageBox";
import ERP from "../modules/ERP"; 
import Fragment from "sap/ui/core/Fragment";
import { WorkOrder } from "../model/types";
import Control from "sap/ui/core/Control";
import formatter from "../model/formatter";

/**
 * @namespace maintenanceanalytics.controller
 */
export default class Main extends Controller {

    private oMainModel: JSONModel;
    private oDataModel: ODataModel;
    private _pDialog: Promise<any>;
    public formatter = formatter;

    public onInit(): void {
        const oViewModel = new JSONModel({
        isBusy: false
    });
    this.getView()?.setModel(oViewModel, "viewModel");
        this.oMainModel = new JSONModel({
            PlannedStats: [],
            ExecutedStats: [],
            PendingStats: [],
            TrendStats: [],    // Datos para la línea de tendencia
            PlannedTotal: 0,   // Contador para el Header de la Card
            ExecutedTotal: 0,
            PendingTotal: 0
        });
        this.getView()?.setModel(this.oMainModel, "mainModel");
        this.oDataModel = (this.getOwnerComponent() as UIComponent).getModel() as ODataModel;
        this._loadDashboardData();
        const aMonthNames = [
        "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
        "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
        ];
        const iCurrentMonth = new Date().getUTCMonth();
        const sMonthLabel = "Tendencia de Órdenes - " + aMonthNames[iCurrentMonth];

        // 3. Lo guardamos en el modelo para que la vista lo lea
        this.oMainModel.setProperty("/CurrentMonthName", sMonthLabel);
        this._loadDashboardData();
    }

    

    public onAfterRendering(): void {
    // Gráficas de barra (Cards pequeñas de 31%)
    this._formatVizFrame("idVizFramePlanned", "#5cbae6"); 
    this._formatVizFrame("idVizFrameExecuted", "#b8d695"); 
    this._formatVizFrame("idVizFramePending", "#fac364");  

    // Gráfica de tendencia (Card ancha de 96%)
    // Pasamos un arreglo con los dos colores para que coincidan con las barras superiores
    this._formatVizFrame("idVizFrameTrend", ["#5cbae6", "#b8d695"]);
}
    private _formatVizFrame(sId: string, sColor: any): void {
    const oVizFrame = this.byId(sId) as any;
    if (!oVizFrame) { return; }

    // Configuraciones base para todas las gráficas
    const oProperties: any = {
        plotArea: {
            // Si sColor es un array (para tendencia), lo usa directo; si no, lo envuelve en []
            colorPalette: Array.isArray(sColor) ? sColor : [sColor],
            dataLabel: { 
                visible: true, 
                style: { fontSize: "8px" },
                showZero: false // Oculta los "0" para no saturar la vista de 31 días
            },
            gridline: { visible: false }
        },
        valueAxis: { 
            title: { visible: true, text :"Nº de ordenes" }, 
            label: { visible: true, style: { fontSize: "9px" } } 
        },
        categoryAxis: { 
            title: { visible: true, text :"Dias del mes" },
            label: { 
                visible: true, 
                style: { fontSize: "9px" },
                rotation: "auto" // ROTACIÓN AUTOMÁTICA: Evita que los 31 días se encimen
            }
        },
        title: { visible: false },
        legend: { visible: false }
    };

    // PERSONALIZACIÓN ESPECÍFICA PARA LA TENDENCIA (96% ancho)
    if (sId === "idVizFrameTrend") {
        oProperties.plotArea.gridline = { visible: true, type: "dash" }; // Guías para lectura diaria
        oProperties.legend = { visible: true, position: "bottom" };      // Leyenda para distinguir Plan vs Ejec
        oProperties.interaction = { selectability: { mode: "single" } };
    }

    oVizFrame.setVizProperties(oProperties);
}



    private async _loadDashboardData(): Promise<void> {
    if (!this.oDataModel) {
        MessageBox.error("Error: Modelo OData no disponible.");
        return;
    }

   const oView = this.getView();

    // 2. Validación de seguridad: Si la vista no existe, detenemos la ejecución
    if (!oView || !this.oDataModel) {
        return; 
    }

    // 3. Ahora podemos usar oView con total seguridad
    const oViewModel = oView.getModel("viewModel") as JSONModel;
    
    if (oViewModel) {
        oViewModel.setProperty("/isBusy", true);
    }

    // 1. Obtenemos el año actual dinámicamente
    const iCurrentYear = new Date().getFullYear();

    // 2. Creamos los objetos de fecha correctos
    // Recordatorio: JavaScript cuenta los meses de 0 a 11
    const oStartDate = new Date(iCurrentYear, 0, 1);   // 1 de Enero
    const oEndDate = new Date(iCurrentYear, 11, 31);   // 31 de Diciembre

    const sEmail = (sap as any).ushell?.Container?.getService("UserInfo")?.getUser()?.getEmail() 
                   || "sapmelmex@melco.com.mx";

    // 3. Creamos el filtro usando el operador BT (Between)
    // Esto enviará un rango: StartDate ge oStartDate and StartDate le oEndDate
    const aFilters = [
        new Filter("Userstatus", FilterOperator.EQ, sEmail),
        new Filter("StartDate", FilterOperator.BT, oStartDate),
        new Filter("FinishDate", FilterOperator.BT, oEndDate)
    ];

    try {
        // Ejecutamos la consulta al ERP con los filtros ajustados
        const oResponse = await ERP.getDataERP("/WorkOrderHeaderSet", this.oDataModel, aFilters);
        
        if (oResponse.data?.results) {
            console.log("Datos brutos de SAP:", oResponse.data.results);
            this.oMainModel.setProperty("/RawResults", oResponse.data.results);
            this._processResults(oResponse.data.results);
        } else {
            MessageBox.information("No se encontraron datos de mantenimiento para el año " + iCurrentYear);
        }
    } catch (oError) {
        MessageBox.error("Fallo en la conexión con el servicio de órdenes.");
    } finally {
        // 3. Apagamos el estado de carga para que las gráficas se muestren
        if (oViewModel) {
            oViewModel.setProperty("/isBusy", false);
    }
}
}

        
       private _processResults(aResults: any[]): void {
        // --- CAMBIO 4: Filtrado previo para obtener longitudes (totales) antes de agrupar ---
        const aPlannedFiltered = aResults.filter(item => item.OrderType === "SM02");
        const aExecutedFiltered = aResults.filter(item => item.OrderType === "SM02" && item.UserSt === "X");
        const aPendingFiltered = aResults.filter(item => item.OrderType === "SM02");

        // --- CAMBIO 5: Invocación de la nueva lógica de tendencia diaria ---
        const aTrendData = this._groupDataByDay(aResults);

        // --- CAMBIO 6: Actualización de totales y gráficas de forma independiente ---
        this.oMainModel.setProperty("/PlannedStats", this._groupDataFromFilteredSet(aPlannedFiltered));
        this.oMainModel.setProperty("/PlannedTotal", aPlannedFiltered.length);

        this.oMainModel.setProperty("/ExecutedStats", this._groupDataFromFilteredSet(aExecutedFiltered));
        this.oMainModel.setProperty("/ExecutedTotal", aExecutedFiltered.length);

        this.oMainModel.setProperty("/PendingStats", this._groupDataFromFilteredSet(aPendingFiltered));
        this.oMainModel.setProperty("/PendingTotal", aPendingFiltered.length);

        this.oMainModel.setProperty("/TrendStats", aTrendData);
    }
    /**
     * Función maestra de agrupación: Asegura orden 01-12 y aplica filtro dinámico
     */

 private _groupDataByDay(aData: any[]): any[] {
    const now = new Date();
    const aDayNames = ["Dom", "Lun", "Mar", "Mie", "Jue", "Vie", "Sab"];
    
    // Usamos UTC para obtener el mes y año actuales sin desfases
    const currentMonth = now.getUTCMonth(); 
    const currentYear = now.getUTCFullYear();
    
    // Calculamos el último día del mes actual
    const lastDayOfMonth = new Date(Date.UTC(currentYear, currentMonth + 1, 0)).getUTCDate();

    const mDays: any = {};
    // Inicializamos todos los días del mes
    for (let i = 1; i <= lastDayOfMonth; i++) {
        const sDay = i.toString().padStart(2, '0');
        mDays[sDay] = { 
            Planned: 0, 
            Executed: 0, 
            plannedIds: [], 
            executedIds: [] 
        };
    }

    aData.forEach(item => {
        const oDate = item.StartDate instanceof Date ? item.StartDate : new Date(item.StartDate);
        
        if (!isNaN(oDate.getTime())) {
            const iMonth = oDate.getUTCMonth();
            const iYear = oDate.getUTCFullYear();
            const iDay = oDate.getUTCDate();

            if (iMonth === currentMonth && iYear === currentYear) {
                const sDay = iDay.toString().padStart(2, '0');
                
                if (mDays[sDay] !== undefined) {
                    const sOrderType = item.OrderType ? item.OrderType.trim() : "";
                    const sId = item.Orderid || item.Aufnr || "Sin ID";

                    if (sOrderType === "SM02") {
                        mDays[sDay].Planned++;
                        mDays[sDay].plannedIds.push(sId);

                        if (item.UserSt === "X") {
                            mDays[sDay].Executed++;
                            mDays[sDay].executedIds.push(sId);
                        }
                    }
                }
            }
        }
    });

    // Mapeo final para la gráfica con formato "Día Nombre" (ej. Lun 01)
    const aTrendArray = Object.keys(mDays).map(key => {
        // Creamos la fecha para obtener el nombre del día de la semana
        const oTempDate = new Date(Date.UTC(currentYear, currentMonth, parseInt(key)));
        const sDayName = aDayNames[oTempDate.getUTCDay()];

        return {
            Day: sDayName + " " + key, // <--- Aquí se genera la etiqueta "Lun 01"
            Planned: mDays[key].Planned,
            Executed: mDays[key].Executed,
            _debugPlanned: mDays[key].plannedIds,
            _debugExecuted: mDays[key].executedIds
        };
    }).sort((a, b) => {
        // Extraemos solo el número para ordenar correctamente
        const iDayA = parseInt(a.Day.split(" ")[1]);
        const iDayB = parseInt(b.Day.split(" ")[1]);
        return iDayA - iDayB;
    });

    return aTrendArray;
}
    private _groupDataFromFilteredSet(aFilteredData: any[]): any[] {
        const mMonths: any = { 
            "01": { Month: "Ene", Count: 0, Sort: 1 }, "02": { Month: "Feb", Count: 0, Sort: 2 },
            "03": { Month: "Mar", Count: 0, Sort: 3 }, "04": { Month: "Abr", Count: 0, Sort: 4 },
            "05": { Month: "May", Count: 0, Sort: 5 }, "06": { Month: "Jun", Count: 0, Sort: 6 },
            "07": { Month: "Jul", Count: 0, Sort: 7 }, "08": { Month: "Ago", Count: 0, Sort: 8 },
            "09": { Month: "Sep", Count: 0, Sort: 9 }, "10": { Month: "Oct", Count: 0, Sort: 10 },
            "11": { Month: "Nov", Count: 0, Sort: 11 }, "12": { Month: "Dic", Count: 0, Sort: 12 }
        };
        
        aFilteredData.forEach((item: any) => {
            const oDate = item.StartDate instanceof Date ? item.StartDate : new Date(item.StartDate);
            if (!isNaN(oDate.getTime())) {
                const sMonthKey = ("0" + (oDate.getMonth() + 1)).slice(-2);
                if (mMonths[sMonthKey]) {
                    mMonths[sMonthKey].Count++;
                }
            }
        });
        // 3. Convertimos a Array y ordenamos por la propiedad Sort (1-12)
        return Object.keys(mMonths).map(key => ({
            Month: mMonths[key].Month,
            Count: mMonths[key].Count,
            Sort: mMonths[key].Sort
        })).sort((a, b) => a.Sort - b.Sort);
    }
public async onOpenPendingDetails(): Promise<void> {
    const oView = this.getView();

    // Validamos que la vista exista para evitar errores de TypeScript 🛡️
    if (!oView) {
        return;
    }
    
    // 1. Filtramos las órdenes pendientes (SM02 que no han sido ejecutadas) 📋
    const aRawResults = this.oMainModel.getProperty("/RawResults") as WorkOrder[] || [];
    const aPendingDetails = aRawResults.filter((item: WorkOrder) => 
        item.OrderType.trim() === "SM02" && item.UserSt !== "X"
    );

    // 2. Guardamos los datos en el modelo para que la tabla del fragmento los muestre
    this.oMainModel.setProperty("/PendingDetails", aPendingDetails);

    // 3. Cargamos y abrimos el diálogo de forma asíncrona
    if (!this._pDialog) {
        this._pDialog = Fragment.load({
            id: oView.getId(),
            name: "maintenanceanalytics.view.fragment.OrderDetailsPen", 
            controller: this
        }).then((oDialog) => {
            // Usamos 'as Control' para que coincida con el tipo esperado por addDependent
            oView.addDependent(oDialog as Control);
            return oDialog;
        });
    }

    const oDialog = await this._pDialog;
    oDialog.open();
}
// Función para cerrar el diálogo
public onCloseDialog(): void {
    this._pDialog.then(oDialog => oDialog.close());
}

    
}