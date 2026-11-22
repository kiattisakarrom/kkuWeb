param([Parameter(Mandatory=$true)][string]$NativeRoot)
$ErrorActionPreference='Stop'
$workspaceRoot=Split-Path -Parent $PSScriptRoot
$assetRoot=Join-Path $workspaceRoot 'back\assets\reports\ipd-drug-use'
$qaRoot=Join-Path $workspaceRoot 'tmp\pdfs'
[void][IO.Directory]::CreateDirectory($assetRoot)
[void][IO.Directory]::CreateDirectory($qaRoot)
[void][Reflection.Assembly]::LoadFrom((Join-Path $NativeRoot 'bin\Debug\CrystalDecisions.CrystalReports.Engine.dll'))
[void][Reflection.Assembly]::LoadFrom((Join-Path $NativeRoot 'bin\Debug\CrystalDecisions.Shared.dll'))
$report=New-Object CrystalDecisions.CrystalReports.Engine.ReportDocument
try {
  $report.Load((Join-Path $NativeRoot 'Report\Sendmix\crpIPDDrugUse.rpt'))
  $sections=@()
  foreach($section in $report.ReportDefinition.Sections){
    $objects=@()
    foreach($obj in $section.ReportObjects){
      $entry=[ordered]@{name=$obj.Name;kind=$obj.Kind.ToString();left=$obj.Left;top=$obj.Top;width=$obj.Width;height=$obj.Height}
      if($obj.Kind.ToString() -eq 'TextObject'){$entry.text=$obj.Text}
      if($obj.Kind.ToString() -eq 'FieldObject'){$entry.field=$obj.DataSource.Name}
      if($obj.Kind.ToString() -in @('TextObject','FieldObject')){
        $entry.font=$obj.Font.Name;$entry.fontSize=$obj.Font.Size;$entry.bold=$obj.Font.Bold
        $entry.align=$obj.ObjectFormat.HorizontalAlignment.ToString();$entry.canGrow=$obj.ObjectFormat.EnableCanGrow
      }
      $objects+=[pscustomobject]$entry
    }
    $sections+=[pscustomobject]@{name=$section.Name;kind=$section.Kind.ToString();height=$section.Height;suppressed=$section.SectionFormat.EnableSuppress;objects=$objects}
  }
  $groups=@();foreach($group in $report.DataDefinition.Groups){$groups+=[pscustomobject]@{field=$group.ConditionField.Name}}
  $sorts=@();foreach($sort in $report.DataDefinition.SortFields){$sorts+=[pscustomobject]@{field=$sort.Field.Name;direction=$sort.SortDirection.ToString()}}
  $formulas=@();foreach($formula in $report.DataDefinition.FormulaFields){$formulas+=[pscustomobject]@{name=$formula.Name;text=$formula.Text}}
  $table=New-Object System.Data.DataTable 'DrugUse'
  foreach($name in @('hn','an','patientnameTH','patientdob','rightnameTH','wardname','orderitemname','orderitemcode','orderqty','instructioncode','frequencycode','medicalsupplies')){[void]$table.Columns.Add($name,[string])}
  foreach($name in @('ed','ned','etc')){[void]$table.Columns.Add($name,[decimal])}
  for($i=0;$i -lt 24;$i++){
    $row=$table.NewRow();$row.hn='QA-HN1';$row.an='QA1001';$row.patientnameTH='ผู้ป่วยจำลองสำหรับทดสอบ';$row.patientdob='26 ปี 1 เดือน 2 วัน'
    $row.rightnameTH='สิทธิ์ทดสอบ';$row.wardname='[W1] หอจำลอง';$row.orderitemcode=('D{0:000}' -f $i);$row.orderitemname='ยาทดสอบ '+$i
    $row.orderqty='26 TAB';$row.instructioncode='PO';$row.frequencycode='BID';$row.ed=0;$row.ned=0;$row.etc=0
    if($i -ge 20){$row.medicalsupplies='เวชภัณฑ์ไม่ใช่ยา';$row.etc=30}else{$row.medicalsupplies='ยา';if($i%2 -eq 0){$row.ed=10.5}else{$row.ned=20.25}}
    $table.Rows.Add($row)
  }
  $report.SetDataSource($table)
  $report.PrintOptions.NoPrinter=$true
  $report.ExportToDisk([CrystalDecisions.Shared.ExportFormatType]::PortableDocFormat,(Join-Path $qaRoot 'ipd-drug-use-native-sample.pdf'))
  foreach($section in $report.ReportDefinition.Sections){foreach($obj in $section.ReportObjects){if($obj.Kind.ToString() -eq 'FieldObject'){$obj.ObjectFormat.EnableSuppress=$true}}}
  $report.ExportToDisk([CrystalDecisions.Shared.ExportFormatType]::PortableDocFormat,(Join-Path $qaRoot 'ipd-drug-use-native-template.pdf'))
  $margins=$report.PrintOptions.PageMargins
  $meta=[ordered]@{source='Report/Sendmix/crpIPDDrugUse.rpt';pageWidth=$report.PrintOptions.PageContentWidth;pageHeight=$report.PrintOptions.PageContentHeight;margins=@{left=$margins.leftMargin;right=$margins.rightMargin;top=$margins.topMargin;bottom=$margins.bottomMargin};groups=$groups;sorts=$sorts;formulas=$formulas;sections=$sections}
  [IO.File]::WriteAllText((Join-Path $assetRoot 'layout.json'),($meta|ConvertTo-Json -Depth 9),[Text.UTF8Encoding]::new($false))
  'Exported original IPD drug-use layout and synthetic samples; no database or printer accessed.'
}finally{$report.Close();$report.Dispose()}
