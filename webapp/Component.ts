import UIComponent from "sap/ui/core/UIComponent";
import { createDeviceModel } from "./model/models";

/**
 * @namespace maintenanceanalytics
 */
export default class Component extends UIComponent {
    public static metadata = {
        manifest: "json",
        config: { 
            fullWidth: true 
                  },
        interfaces: [
            "sap.ui.core.IAsyncContentCreation"
        ]
    };

    public init(): void {
        // Llamar al init del padre primero
        super.init();
        
        // set the device model
        this.setModel(createDeviceModel(), "device");

        // Inicializar el router
        this.getRouter().initialize();
    }
}