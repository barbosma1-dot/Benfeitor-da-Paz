import * as XLSX from 'xlsx';

/**
 * Exporta uma lista de objetos JSON para um arquivo Excel (.xlsx) de forma limpa.
 * @param data Array de objetos com os dados a serem exportados
 * @param fileName Nome do arquivo de saída (sem a extensão)
 * @param sheetName Nome da aba na planilha
 */
export function exportToExcel(data: any[], fileName: string, sheetName: string = 'Dados') {
  try {
    if (!data || data.length === 0) {
      alert('Nenhum dado disponível para exportação.');
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    
    // Dispara o download automático do arquivo Excel no navegador
    XLSX.writeFile(workbook, `${fileName}.xlsx`);
  } catch (error: any) {
    console.error('[Excel Utility] Erro ao exportar planilha:', error);
    alert('Erro inesperado ao gerar arquivo Excel: ' + error.message);
  }
}
