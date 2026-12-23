import { Component, OnInit } from '@angular/core';

@Component({
    selector: 'dfam-classification-layout',
    templateUrl: './classification-layout.component.html',
    styleUrls: ['./classification-layout.component.scss'],
    standalone: false
})
export class ClassificationLayoutComponent implements OnInit {

  navLinks = [
    { path: './explorer', label: 'CLASSIFICATION' },
    { path: './dna-termini', label: 'DNA TRANSPOSON TERMINI' },
  ];

  constructor() { }

  ngOnInit() {
  }

}
