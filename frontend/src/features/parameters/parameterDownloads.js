import api from '../../api';
import { downloadBlob } from '../../utils/download';

export const downloadParameterPdf = (paramId) => downloadBlob(
    api.get(`/api/admin/parameters/${paramId}/pdf`, { responseType: 'blob' }),
    `Parameter_${paramId}.pdf`
);

export const downloadParameterDataXlsx = (paramId) => downloadBlob(
    api.get(`/api/admin/parameters/${paramId}/data-xlsx`, { responseType: 'blob' }),
    `Parameter_${paramId}_data.xlsx`
);
